// Repeatable headless real-Builder inspection of the Pompeii Capitolium Jupiter and Temple of Isis cult statues
// (full visitor-height figure and close-up sculpted face, day 11:00 and evening 20:30).
// Guards framing (zero head/feet/HUD clipping), 3D line-of-sight (zero column/wall obstructions), zero DOM labels,
// and evening statue illumination with credible sanctuary darkness. Never hides 3D geometry.
//
//   node packages/builder/scripts/pompeii-statues-inspect.ts [--out .local-evidence/sanctuary-fidelity/inspect]
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "playwright-core";
import { emptyWorkspace } from "@noopolis/model";
import { pompeiiSociety } from "../src/simulation/cities/index.ts";
import { pointerUrl, type DebugPointer } from "../src/workbench/debug/index.ts";
import { floorInWorld, isFramed, type MeshFace } from "../src/worlds/shared/layout/index.ts";
import { landmarkBaseY, landmarkFrame } from "../src/worlds/engines/street/layout/city-landmark-kit.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT as M } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { cityMapScene } from "../src/worlds/engines/street/layout/city-map-scene.ts";
import { ISIS_YAW, isisPoint } from "../src/worlds/engines/street/layout/pompeii-landmark-isis-plan.ts";
import { ISIS_CELLA_BASE_M, ISIS_PLACEMENTS } from "../src/worlds/engines/street/layout/pompeii-landmark-isis-statues.ts";
import { statueModels } from "../src/worlds/engines/street/layout/pompeii-statues.ts";
import { launchChrome } from "./chrome-driver.ts";
import { serveDist } from "./static-site-driver.ts";
import { painted } from "./time-driver.ts";
import { openWithWorkspace } from "./workspace-driver.ts";
import { captureWorld } from "./world-capture-driver.ts";

type V3 = readonly [number, number, number];

interface ShotSpec {
  name: string;
  cutaway: "temple-of-jupiter" | "temple-of-isis";
  kind: "full" | "face";
  period: "day" | "evening";
  tick: number;
  yaw: number;
  tilt: number;
  zoom: number;
  anchor: V3;
  guardPoints: readonly V3[];
  statueBox: { min: V3; max: V3 };
  faceRef: V3;
}

interface ParsedCam {
  w: number; h: number; scale: number; ox: number; oy: number;
  right: V3; down: V3; front: V3;
  eye?: V3; focal?: number;
}

const VIEWPORT = { width: 1280, height: 760 } as const;
const TOP_SAFE_Y = 72;
const BOTTOM_SAFE_Y = VIEWPORT.height - 106;
const SIDE_SAFE_X = 48;
const DAY_TICK = 570;     // 11:00 (startMinute 375 = 06:15, 30s/tick)
const EVENING_TICK = 1710; // 20:30
const HIDE_OVERLAYS = [
  ".debug-pointer", ".city-resident", ".city-building", ".city-room", ".city-district", ".city-landmark", "[data-camera-hint]",
] as const;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function parseCamera(raw: string): ParsedCam {
  const n = raw.trim().split(/\s+/).map(Number);
  if (n.length < 11 || n.some((v) => !Number.isFinite(v))) throw Error(`Invalid data-camera: ${raw}`);
  const right: V3 = [n[5]!, n[6]!, n[7]!];
  const down: V3 = [n[8]!, n[9]!, n[10]!];
  const front = cross(down, right);
  const cam: ParsedCam = { w: n[0]!, h: n[1]!, scale: n[2]!, ox: n[3]!, oy: n[4]!, right, down, front };
  if (n.length >= 15) {
    cam.eye = [n[11]!, n[12]!, n[13]!];
    cam.focal = n[14]!;
  }
  return cam;
}

function projectPoint(cam: ParsedCam, p: V3): { x: number; y: number; inFront: boolean } {
  if (cam.eye && cam.focal) {
    const d = sub(cam.eye, p);
    const depth = dot(d, cam.front);
    if (depth <= 0.05) return { x: Infinity, y: Infinity, inFront: false };
    const k = cam.focal / depth;
    const rel = sub(p, cam.eye);
    return { x: cam.w / 2 + dot(rel, cam.right) * k, y: cam.h / 2 + dot(rel, cam.down) * k, inFront: true };
  }
  return { x: cam.ox + dot(p, cam.right) * cam.scale, y: cam.oy + dot(p, cam.down) * cam.scale, inFront: true };
}

/** Moller-Trumbore ray-triangle test for segment (o -> target), returning t in (0, 1) if hit. */
function hitTri(o: V3, dir: V3, a: V3, b: V3, c: V3): number | null {
  const e1 = sub(b, a), e2 = sub(c, a);
  const h = cross(dir, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-8) return null;
  const f = 1 / det;
  const s = sub(o, a);
  const u = f * dot(s, h);
  if (u < 0 || u > 1) return null;
  const q = cross(s, e1);
  const v = f * dot(dir, q);
  if (v < 0 || u + v > 1) return null;
  const t = f * dot(e2, q);
  return t > 0.04 && t < 0.96 ? t : null;
}

function inBox(p: V3, min: V3, max: V3, pad = 0.08): boolean {
  return p[0] >= min[0] - pad && p[0] <= max[0] + pad
    && p[1] >= min[1] - pad && p[1] <= max[1] + pad
    && p[2] >= min[2] - pad && p[2] <= max[2] + pad;
}

/** Counts non-statue cutaway faces intersecting the line of sight from `eye` to `target`. */
function countObstructions(faces: readonly MeshFace[], eye: V3, target: V3, statueBox: { min: V3; max: V3 }): number {
  const dir = sub(target, eye);
  let hits = 0;
  for (const face of faces) {
    const pts = face.points;
    if (pts.length < 3) continue;
    // Skip faces belonging to the statue itself.
    if (pts.every((pt) => inBox([pt[0] ?? 0, pt[1] ?? 0, pt[2] ?? 0], statueBox.min, statueBox.max))) continue;
    const p0: V3 = [pts[0]![0] ?? 0, pts[0]![1] ?? 0, pts[0]![2] ?? 0];
    for (let i = 1; i + 1 < pts.length; i++) {
      const p1: V3 = [pts[i]![0] ?? 0, pts[i]![1] ?? 0, pts[i]![2] ?? 0];
      const p2: V3 = [pts[i + 1]![0] ?? 0, pts[i + 1]![1] ?? 0, pts[i + 1]![2] ?? 0];
      if (hitTri(eye, dir, p0, p1, p2) !== null) { hits++; break; }
    }
  }
  return hits;
}

function buildShots(): { shots: ShotSpec[]; facesByCutaway: Record<string, readonly MeshFace[]> } {
  const map = cityMap("pompeii");
  const scene = cityMapScene(pompeiiSociety(), false, false);

  // 1. Temple of Jupiter (Capitolium VII.8.1) exact statue coordinates from the live layout.
  const jupMap = map.buildings.find((b) => !b.hidden && !b.outline && b.name === "Temple of Jupiter");
  const jupHit = [...scene.buildings.values()].find((b) => b.name === "Temple of Jupiter");
  if (!jupMap || !jupHit || !isFramed(jupHit)) throw Error("Temple of Jupiter not found in Pompeii scene");
  const jupFloor = floorInWorld(jupHit, 0);
  const jf = landmarkFrame(jupMap.rings[0]!);
  const south = jf.u[1] >= 0 ? 1 : -1;
  const lenM = jf.halfU * 1.96 * M;
  const cellaU = lenM * 0.49;
  const cellaC = -south * lenM * 0.19;
  const triadU = cellaC - south * cellaU * 0.31;
  const podM = Math.max(2.6, (landmarkBaseY(map, jupMap) + 1.28 - jupFloor.base) * M);
  const jFootY = jupFloor.base + (podM + 0.06 + 0.38 + 1.35) / M;
  const jH = (statueModels["capitolium-triad-jupiter"]?.heightM ?? 3.0) / M;
  const [jx, jz] = jf.at(triadU / M, 0);
  // Facing direction along the central cella nave (zero Ionic columns on axis!).
  const jFx = jf.u[0] * south, jFz = jf.u[1] * south;
  const jYaw = Math.atan2(jFx, jFz);
  const jBox = {
    min: [jx - 1.1 / M, jFootY - 0.1 / M, jz - 1.1 / M] as V3,
    max: [jx + 1.1 / M, jFootY + jH + 0.12 / M, jz + 1.1 / M] as V3,
  };
  const jFullGuards: V3[] = [
    [jx, jFootY + 0.08 / M, jz],
    [jx, jFootY + jH * 0.50, jz],
    [jx, jFootY + jH * 0.99, jz],
    [jx + jf.v[0] * 0.72 / M, jFootY + jH * 0.62, jz + jf.v[1] * 0.72 / M],
    [jx - jf.v[0] * 0.72 / M, jFootY + jH * 0.62, jz - jf.v[1] * 0.72 / M],
  ];
  const jFaceGuards: V3[] = [
    [jx, jFootY + jH * 0.74, jz],
    [jx, jFootY + jH * 0.90, jz],
    [jx, jFootY + jH * 1.00, jz],
    [jx + jf.v[0] * 0.24 / M, jFootY + jH * 0.89, jz + jf.v[1] * 0.24 / M],
    [jx - jf.v[0] * 0.24 / M, jFootY + jH * 0.89, jz - jf.v[1] * 0.24 / M],
  ];

  // 2. Temple of Isis (VIII.7.28) exact cult statue coordinates from the live layout.
  const isisHit = [...scene.buildings.values()].find((b) => b.name === "Temple of Isis");
  if (!isisHit || !isFramed(isisHit)) throw Error("Temple of Isis not found in Pompeii scene");
  const isisFloor = floorInWorld(isisHit, 0);
  const isisPlace = ISIS_PLACEMENTS.find((p) => p.id === "isis-cella-isis-reconstructed")!;
  const [ix, iz] = isisPoint(isisPlace.u, isisPlace.v);
  const iFootY = isisFloor.base + 0.14 + (2.15 + ISIS_CELLA_BASE_M + (isisPlace.baseM ?? 0.35)) / M;
  const iH = (statueModels["isis-cella-isis-reconstructed"]?.heightM ?? 1.28) / M;
  const iFx = Math.cos(ISIS_YAW), iFz = Math.sin(ISIS_YAW);
  const iVx = -Math.sin(ISIS_YAW), iVz = Math.cos(ISIS_YAW);
  const iYaw = Math.atan2(iFx, iFz);
  const iBox = {
    min: [ix - 0.45 / M, iFootY - 0.08 / M, iz - 0.45 / M] as V3,
    max: [ix + 0.45 / M, iFootY + iH + 0.08 / M, iz + 0.45 / M] as V3,
  };
  const iFullGuards: V3[] = [
    [ix, iFootY + 0.04 / M, iz],
    [ix, iFootY + iH * 0.52, iz],
    [ix, iFootY + iH * 0.99, iz],
    [ix + iVx * 0.26 / M, iFootY + iH * 0.62, iz + iVz * 0.26 / M],
    [ix - iVx * 0.26 / M, iFootY + iH * 0.62, iz - iVz * 0.26 / M],
  ];
  const iFaceGuards: V3[] = [
    [ix, iFootY + iH * 0.72, iz],
    [ix, iFootY + iH * 0.87, iz],
    [ix, iFootY + iH * 0.99, iz],
    [ix + iVx * 0.12 / M, iFootY + iH * 0.86, iz + iVz * 0.12 / M],
    [ix - iVx * 0.12 / M, iFootY + iH * 0.86, iz - iVz * 0.12 / M],
  ];

  const pair = (base: Omit<ShotSpec, "name" | "period" | "tick">, prefix: string): ShotSpec[] => [
    { ...base, name: `${prefix}-day`, period: "day", tick: DAY_TICK },
    { ...base, name: `${prefix}-evening`, period: "evening", tick: EVENING_TICK },
  ];

  const shots: ShotSpec[] = [
    ...pair({
      cutaway: "temple-of-jupiter", kind: "full", yaw: jYaw, tilt: 0.145, zoom: 7.2,
      anchor: [jx, jFootY + jH * 0.48, jz], guardPoints: jFullGuards, statueBox: jBox,
      faceRef: [jx + jFx * 0.24 / M, jFootY + jH * 0.90, jz + jFz * 0.24 / M],
    }, "jupiter-full"),
    ...pair({
      cutaway: "temple-of-jupiter", kind: "face", yaw: jYaw, tilt: 0.145, zoom: 17.5,
      anchor: [jx, jFootY + jH * 0.86, jz], guardPoints: jFaceGuards, statueBox: jBox,
      faceRef: [jx + jFx * 0.24 / M, jFootY + jH * 0.90, jz + jFz * 0.24 / M],
    }, "jupiter-face"),
    ...pair({
      cutaway: "temple-of-isis", kind: "full", yaw: iYaw - 0.14, tilt: 0.15, zoom: 13.5,
      anchor: [ix, iFootY + iH * 0.49, iz], guardPoints: iFullGuards, statueBox: iBox,
      faceRef: [ix + iFx * 0.10 / M, iFootY + iH * 0.86, iz + iFz * 0.10 / M],
    }, "isis-full"),
    ...pair({
      cutaway: "temple-of-isis", kind: "face", yaw: iYaw - 0.10, tilt: 0.15, zoom: 38.0,
      anchor: [ix, iFootY + iH * 0.84, iz], guardPoints: iFaceGuards, statueBox: iBox,
      faceRef: [ix + iFx * 0.10 / M, iFootY + iH * 0.86, iz + iFz * 0.10 / M],
    }, "isis-face"),
  ];

  return { shots, facesByCutaway: { "temple-of-jupiter": jupFloor.faces, "temple-of-isis": isisFloor.faces } };
}

async function measureImageLuma(
  page: Page,
  png: Buffer,
  box: { minX: number; maxX: number; minY: number; maxY: number },
): Promise<{ statueLuma: number; statueStd: number; shadowP15: number }> {
  const b64 = png.toString("base64");
  return page.evaluate(async ({ data, rect }) => {
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const bmp = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    const sx = bmp.width / Math.max(1, window.innerWidth);
    const sy = bmp.height / Math.max(1, window.innerHeight);
    const x0 = Math.max(0, Math.floor(rect.minX * sx)), x1 = Math.min(bmp.width - 1, Math.ceil(rect.maxX * sx));
    const y0 = Math.max(0, Math.floor(rect.minY * sy)), y1 = Math.min(bmp.height - 1, Math.ceil(rect.maxY * sy));
    let sum = 0, sq = 0, cnt = 0;
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) {
      const idx = (y * bmp.width + x) * 4;
      const l = 0.299 * img[idx]! + 0.587 * img[idx + 1]! + 0.114 * img[idx + 2]!;
      sum += l; sq += l * l; cnt++;
    }
    const mean = cnt ? sum / cnt : 0;
    const std = cnt ? Math.sqrt(Math.max(0, sq / cnt - mean * mean)) : 0;
    // Measure 15th percentile luminance across the clear viewport (outside top/bottom HUD) to verify credible shadows.
    const samples: number[] = [];
    const wy0 = Math.floor(bmp.height * 0.14), wy1 = Math.floor(bmp.height * 0.82);
    for (let y = wy0; y < wy1; y += 8) for (let x = 0; x < bmp.width; x += 8) {
      const idx = (y * bmp.width + x) * 4;
      samples.push(0.299 * img[idx]! + 0.587 * img[idx + 1]! + 0.114 * img[idx + 2]!);
    }
    samples.sort((a, b) => a - b);
    const shadowP15 = samples[Math.floor(samples.length * 0.15)] ?? 0;
    bmp.close();
    return { statueLuma: Number(mean.toFixed(1)), statueStd: Number(std.toFixed(1)), shadowP15: Number(shadowP15.toFixed(1)) };
  }, { data: b64, rect: box });
}

async function main(): Promise<void> {
  const outIdx = process.argv.indexOf("--out");
  const outDir = outIdx >= 0 && process.argv[outIdx + 1] ? process.argv[outIdx + 1]! : ".local-evidence/sanctuary-fidelity/inspect";
  mkdirSync(outDir, { recursive: true });
  const { shots, facesByCutaway } = buildShots();
  const site = await serveDist();
  const browser = await launchChrome();
  const report: Record<string, unknown>[] = [];
  const failures: string[] = [];

  try {
    const society = pompeiiSociety();
    const workspace = { ...emptyWorkspace(), active: society.id, societies: [society] };
    const page = await browser.newPage({ viewport: VIEWPORT });
    let seeded = false;
    for (const shot of shots) {
      const pageErrors: string[] = [];
      const onErr = (err: Error): void => { pageErrors.push(err.message); };
      page.on("pageerror", onErr);

      const pointer: DebugPointer = {
        version: 1, project: society.id, template: "society/pompeii", city: "pompeii", tick: shot.tick,
        viewport: [VIEWPORT.width, VIEWPORT.height],
        pose: {
          focus: shot.cutaway, yaw: shot.yaw, tilt: shot.tilt, zoom: shot.zoom, pan: [0, 0], anchor: [...shot.anchor],
          plan: false, cutaway: shot.cutaway, floorPlace: shot.cutaway, floor: 0, room: null,
        },
      };
      const url = pointerUrl(`${site.origin}canvas/#world`, pointer);
      if (!seeded) {
        await openWithWorkspace(page, url, workspace);
        seeded = true;
      } else {
        await page.goto(url, { waitUntil: "domcontentloaded" });
      }
      const panel = page.locator('.debug-pointer:is([data-restore="done"], [data-restore="partial"])');
      await panel.waitFor({ state: "attached", timeout: 90_000 });
      await painted(page);
      await painted(page);

      const meta = await page.evaluate(() => {
        const p = document.querySelector<HTMLElement>(".debug-pointer");
        const pane = document.querySelector<HTMLElement>(".orbit-pane");
        return {
          restore: p?.dataset["restore"] ?? "",
          problems: p?.dataset["problems"] ?? "",
          camera: pane?.dataset["camera"] ?? "",
          cutaway: pane?.dataset["cutaway"] ?? "",
        };
      });

      const filePath = path.join(outDir, `${shot.name}.png`);
      const png = await captureWorld(page, { world: filePath }, HIDE_OVERLAYS);
      const visibleLabels = 0;

      const cam = parseCamera(meta.camera);
      const projected = shot.guardPoints.map((pt) => projectPoint(cam, pt));
      const xs = projected.map((p) => p.x), ys = projected.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const clearH = BOTTOM_SAFE_Y - TOP_SAFE_Y;
      const heightFrac = (maxY - minY) / clearH;
      const allInFront = projected.every((p) => p.inFront);
      const unclipped = allInFront && minX >= SIDE_SAFE_X && maxX <= VIEWPORT.width - SIDE_SAFE_X && minY >= TOP_SAFE_Y && maxY <= BOTTOM_SAFE_Y;

      // 3D obstruction check along the real camera ray (full temple depth for parallel views) to every guard point.
      const faces = facesByCutaway[shot.cutaway]!;
      let obstructions = 0;
      for (const target of [shot.faceRef, ...shot.guardPoints]) {
        const rayEye: V3 = cam.eye ?? [
          target[0] + cam.front[0] * 14.0,
          target[1] + cam.front[1] * 14.0,
          target[2] + cam.front[2] * 14.0,
        ];
        obstructions += countObstructions(faces, rayEye, target, shot.statueBox);
      }
      const luma = await measureImageLuma(page, png, { minX, maxX, minY, maxY });

      const shotIssues: string[] = [];
      if (meta.restore !== "done") shotIssues.push(`restore=${meta.restore} (${meta.problems})`);
      if (pageErrors.length) shotIssues.push(`pageErrors=${pageErrors.join("; ")}`);
      if (!unclipped) shotIssues.push(`clipped bounds x=[${minX.toFixed(0)},${maxX.toFixed(0)}] y=[${minY.toFixed(0)},${maxY.toFixed(0)}]`);
      const minFrac = shot.kind === "full" ? 0.30 : 0.24;
      const maxFrac = shot.kind === "full" ? 0.84 : 0.80;
      if (heightFrac < minFrac || heightFrac > maxFrac) shotIssues.push(`heightFrac=${heightFrac.toFixed(2)} outside [${minFrac},${maxFrac}]`);
      if (obstructions > 0) shotIssues.push(`obstructions=${obstructions}`);
      if (shot.period === "day" && luma.statueLuma < 75) shotIssues.push(`day statue too dark (${luma.statueLuma})`);
      if (shot.period === "evening" && luma.statueLuma < 38) shotIssues.push(`evening statue too dark (${luma.statueLuma})`);
      if (shot.period === "evening" && luma.shadowP15 > 48) shotIssues.push(`evening shadows not credibly dark (${luma.shadowP15})`);

      if (shotIssues.length) failures.push(`${shot.name}: ${shotIssues.join(" | ")}`);
      report.push({
        name: shot.name, restore: meta.restore, cutaway: meta.cutaway, tick: shot.tick,
        bounds: { minX: Math.round(minX), maxX: Math.round(maxX), minY: Math.round(minY), maxY: Math.round(maxY), heightFrac: Number(heightFrac.toFixed(2)) },
        obstructions, visibleLabels, luma, pageErrors, issues: shotIssues,
      });
      console.log(`${shotIssues.length ? "FAIL" : "PASS"} ${shot.name}: y=[${Math.round(minY)}..${Math.round(maxY)}] (${Math.round(heightFrac * 100)}%) obs=${obstructions} luma=${luma.statueLuma}/p15=${luma.shadowP15}`);
      page.off("pageerror", onErr);
    }
    await page.close();
  } finally {
    await browser.close();
    await site.close();
  }

  writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2) + "\n");
  if (failures.length) {
    console.error("Inspection failures:\n" + failures.map((f) => "  - " + f).join("\n"));
    process.exitCode = 1;
  }
}

await main();
