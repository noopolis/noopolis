// Packs restored house fronts into one set of atlases per 96-unit map tile, beside the fronts the city has already.
// Near the camera a tile draws its 64 px/m sheets, farther away and on phones the half size.
// Usage: node --conditions=noopolis-source scripts/city-facades-pack.ts <plan.json> <frontsDir> [outDir]
// <plan.json>: [{ id, b, widthM, maxHM, pxW, pxH }]; <frontsDir>: <id>.webp with a clear sky and <id>.json with "pass".
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CITY_UNIT } from "@noopolis/model";
import { PNG } from "pngjs";
import { cityMap, type CityMap, type MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { cityById } from "../src/worlds/engines/street/layout/city-registry.ts";
import { dressedShells, skippedBuilding } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import { HOUSE_TILE } from "../src/worlds/engines/street/three/city-backdrop-index.ts";
import { landmarkOwner } from "../src/worlds/engines/street/three/city-backdrop-landmarks.ts";
import { inFootprint } from "../src/worlds/shared/layout/index.ts";
import type { PhotoFacadeAtlasEntry, PhotoFacadeEdge, PhotoFacadesManifest } from "../src/worlds/shared/three/photo-facade-types.ts";
import { loadRestoredPilotFacade, type PilotMetaEntry } from "./city-facades-pilot.ts";
import type { FacadePanoMeta, RectifiedFacade } from "./city-facades-rectify.ts";
import { collectUnifiedFronts, type PanoSightPoint, type UnifiedFrontTarget } from "./city-facades-unify.ts";

const ATLAS = 2048, PAD = 2, RECESS = 64;
const r1 = (n: number): number => Math.round(n * 10) / 10, r2 = (n: number): number => Math.round(n * 100) / 100, r4 = (n: number): number => Number(n.toFixed(4));

interface Placed { readonly target: UnifiedFrontTarget; readonly members: UnifiedFrontTarget["members"]; readonly fac: RectifiedFacade }
interface Sheet { readonly items: { readonly p: Placed; readonly x: number; readonly y: number }[]; width: number; height: number }

const blocks = (b: MapBuilding, self: number): boolean => b.index !== self && !b.hidden && !b.outline && b.use !== "houseboat";

/** The wall edges of each house that a street or canal can see, one flat front per house. */
function frontTargets(map: CityMap, wanted: ReadonlySet<number>, sight: readonly PanoSightPoint[]): (meta: PilotMetaEntry) => Omit<Placed, "fac"> | null {
  const none = new Set<number>(), outlineOf = (part: MapBuilding): MapBuilding | undefined => (part.partOf === undefined ? undefined : map.buildings[part.partOf]);
  const houses = [...wanted].map((id) => map.buildings[id]!).filter((b) => b && !skippedBuilding(b, none) && !landmarkOwner(map, b, outlineOf(b)));
  const around = new Set(houses);
  for (const b of houses) for (const n of map.buildingsNear(b.centre[0], b.centre[1], 18)) if (!skippedBuilding(n, none) && n.use !== "houseboat") around.add(n);
  const { drawn, party } = dressedShells(houses, [...around], outlineOf, map, false), shells = new Map(drawn.map((s) => [s.building.index, s]));
  const yards = map.yards?.patches ?? [];
  const inYard = (x: number, z: number): boolean => yards.some((p) => x >= p.box[0] && x <= p.box[1] && z >= p.box[2] && z <= p.box[3] && inFootprint([x, z], p.rings));

  const closed = (id: number, edge: number, flip: boolean): boolean => {
    const ring = map.buildings[id]!.rings[0] ?? [];
    if (edge >= ring.length) return true;
    const a = ring[edge]!, c = ring[(edge + 1) % ring.length]!, [l, r] = flip ? [c, a] : [a, c];
    const dx = r[0] - l[0], dz = r[1] - l[1], length = Math.hypot(dx, dz);
    if (length * CITY_UNIT < 0.8) return true;
    const at = (m: number): [number, number] => [(l[0] + r[0]) / 2 - dz / length * m / CITY_UNIT, (l[1] + r[1]) / 2 + dx / length * m / CITY_UNIT];
    const near = at(0.5);
    if (map.buildingsNear(near[0], near[1], 4).some((n) => blocks(n, id) && inFootprint(near, n.rings))) return true;
    // One probe in green is a front garden or a tree bed; two are a yard behind the houses.
    if ([1, 2.5, 4.5].filter((m) => inYard(...at(m))).length > 1) return true;
    const shell = shells.get(id);
    let shared = 0;
    if (shell) for (const s of party.stretches(shell, a, c, () => 10, shell.group)) if (s.twin || s.neighbour) shared += s.to - s.from;
    return shared > 0.35;
  };
  const sees = (mx: number, mz: number, ox: number, oz: number, px: number, pz: number, self: number): boolean => {
    const sx = mx + ox * 0.35, sz = mz + oz * 0.35, near = map.buildingsNear((sx + px) / 2, (sz + pz) / 2, Math.hypot(px - sx, pz - sz) / 2 + 1);
    for (let k = 1; k <= 6; k++) {
      const x = sx + (px - sx) * k / 7, z = sz + (pz - sz) * k / 7;
      if (near.some((n) => blocks(n, self) && x >= n.box[0] && x <= n.box[1] && z >= n.box[2] && z <= n.box[3] && inFootprint([x, z], n.rings))) return false;
    }
    return true;
  };

  const byHouse = new Map<number, UnifiedFrontTarget[]>();
  for (const t of collectUnifiedFronts(drawn, party, sight, sees)) byHouse.set(t.buildingIndex, [...(byHouse.get(t.buildingIndex) ?? []), t]);
  return (meta) => {
    const best = (byHouse.get(meta.b) ?? []).map((target) => {
      const members = target.members.filter((m) => !m.isJog && !closed(meta.b, m.edgeIndex, m.flip));
      return { target, members, open: members.reduce((sum, m) => sum + (m.uFrac1 - m.uFrac0) * target.widthM, 0), off: Math.abs(target.widthM - meta.widthM) / Math.max(1, meta.widthM) };
    }).filter((x) => x.members.length > 0 && x.open >= meta.widthM * 0.65).sort((a, b) => a.off - b.off)[0];
    return best && best.off <= 0.12 ? { target: best.target, members: best.members } : null;
  };
}

/** Row of the packed picture (fine below the split, coarse above) at a height on the wall. */
function rowAt(fac: RectifiedFacade, yM: number): number {
  if (!fac.splitH) return fac.height * (1 - yM / fac.maxHM);
  const [split, share] = fac.splitH;
  return yM <= split ? fac.height * (1 - share * yM / split) : fac.height * (1 - share) * (1 - (yM - split) / (fac.maxHM - split));
}

/** An opening that lies across two wall edges has no glass of its own: it closes and the photo stays whole there. */
function wholeWindows({ target, members, fac }: Placed): RectifiedFacade["windows"] {
  const perM = fac.width / target.widthM;
  return fac.windows.filter((win) => {
    if (!(win[4] & RECESS) || members.some((m) => win[0] >= m.uFrac0 * target.widthM - 0.01 && win[1] <= m.uFrac1 * target.widthM + 0.01)) return true;
    const y0 = Math.max(0, Math.floor(rowAt(fac, win[3] + 0.08))), y1 = Math.min(fac.height, rowAt(fac, win[2] - 0.08));
    for (let y = y0; y < y1; y++) for (let x = Math.max(0, Math.floor((win[0] - 0.08) * perM)); x < Math.min(fac.width, (win[1] + 0.08) * perM); x++) {
      const o = (y * fac.width + x) * 4 + 3;
      if (fac.rgba[o] === 96 || fac.rgba[o] === 128) fac.rgba[o] = 255;
    }
    return false;
  });
}

/** Rows of pictures, highest first, on as few sheets as they need; a sheet is only as large as its pictures. */
function sheetsOf(placed: readonly Placed[]): Sheet[] {
  const sheets: Sheet[] = [];
  let x = PAD, y = PAD, row = 0, sheet: Sheet | null = null;
  for (const p of [...placed].sort((a, b) => b.fac.height - a.fac.height || a.target.buildingIndex - b.target.buildingIndex)) {
    const { width: w, height: h } = p.fac;
    if (x + w + PAD > ATLAS) { x = PAD; y += row + PAD; row = 0; }
    if (!sheet || y + h + PAD > ATLAS) { sheets.push((sheet = { items: [], width: 0, height: 0 })); x = y = PAD; row = 0; }
    sheet.items.push({ p, x, y });
    x += w + PAD; row = Math.max(row, h);
    sheet.width = Math.max(sheet.width, x); sheet.height = Math.max(sheet.height, y + h + PAD);
  }
  // Whole mip levels down to the phone size and below.
  for (const s of sheets) { s.width = Math.min(ATLAS, Math.ceil(s.width / 64) * 64); s.height = Math.min(ATLAS, Math.ceil(s.height / 64) * 64); }
  return sheets;
}

function drawSheet(s: Sheet): Buffer {
  const out = Buffer.alloc(s.width * s.height * 4);
  for (const { p: { fac }, x: left, y: top } of s.items) for (let y = -1; y <= fac.height; y++) {
    const from = Math.max(0, Math.min(fac.height - 1, y)) * fac.width * 4, to = ((top + y) * s.width + left) * 4, row = fac.rgba.subarray(from, from + fac.width * 4);
    out.set(row, to); out.set(row.subarray(0, 4), to - 4); out.set(row.subarray(-4), to + row.length);
  }
  return out;
}

function saveWebp(rgba: Buffer, w: number, h: number, file: string, quality: number, half: boolean): number {
  const png = new PNG({ width: w, height: h }), raw = `${file}.tmp.png`;
  png.data = rgba; writeFileSync(raw, PNG.sync.write(png));
  execFileSync("cwebp", ["-quiet", "-q", String(quality), "-alpha_q", "100", ...(half ? ["-resize", String(w / 2), String(h / 2)] : []), raw, "-o", file]);
  unlinkSync(raw);
  return statSync(file).size;
}

function gablePart(gable: readonly number[], from: number, to: number): number[] {
  const n = gable.length - 1;
  return Array.from({ length: 9 }, (_, i) => {
    const f = Math.max(0, Math.min(n, (from + (to - from) * i / 8) * n)), k = Math.min(n - 1, Math.floor(f));
    return r1(gable[k]! * (1 - (f - k)) + gable[k + 1]! * (f - k));
  });
}

function edgesOf(s: Sheet, id: string): PhotoFacadeEdge[] {
  return s.items.flatMap(({ p, x, y }) => {
    const { target, members, fac } = p, windows = wholeWindows(p), u0 = (x + 0.5) / s.width, du = (fac.width - 1) / s.width;
    return members.map((m): PhotoFacadeEdge => {
      const from = m.uFrac0 * target.widthM, widthM = (m.uFrac1 - m.uFrac0) * target.widthM;
      const wins = windows.filter((w) => (w[0] + w[1]) / 2 >= from && (w[0] + w[1]) / 2 <= from + widthM)
        .map((w): [number, number, number, number, number] => [r2(Math.max(0.02, w[0] - from)), r2(Math.min(widthM - 0.02, w[1] - from)), w[4] & 1 && w[2] < 0.35 ? 0.072 : r2(w[2]), r2(w[3]), w[4]])
        .filter((w) => w[1] - w[0] >= 0.34);
      return {
        b: target.buildingIndex, e: m.edgeIndex, z: id, h: fac.maxHM, flip: m.flip,
        uv: [r4(u0 + du * m.uFrac0), r4(1 - (y + fac.height - 0.5) / s.height), r4(u0 + du * m.uFrac1), r4(1 - (y + 0.5) / s.height)],
        rgb: fac.wallRgb, trim: fac.trimRgb, gable: gablePart(fac.gableTopM, m.uFrac0, m.uFrac1), wins, ...(fac.splitH && { splitH: fac.splitH }),
      };
    });
  });
}

function main(): void {
  const [planPath, fronts, outArg] = process.argv.slice(2);
  if (!planPath || !fronts) throw new Error("usage: city-facades-pack.ts <plan.json> <frontsDir> [outDir]");
  const home = path.resolve("../registry/cities/amsterdam/facades"), out = path.resolve(outArg ?? home);
  mkdirSync(out, { recursive: true });
  if (out !== home) cpSync(home, out, { recursive: true });
  const passed = (id: string): boolean => existsSync(path.join(fronts, `${id}.json`)) && (JSON.parse(readFileSync(path.join(fronts, `${id}.json`), "utf8")) as { pass: boolean }).pass;
  const plan = (JSON.parse(readFileSync(planPath, "utf8")) as PilotMetaEntry[]).filter((m) => passed(m.id) && existsSync(path.join(fronts, `${m.id}.webp`)));
  const city = cityById("amsterdam"), map = cityMap("amsterdam"), panos = [process.env.PANOS, process.env.PANOS_MORE].filter((f): f is string => !!f);
  const sight = panos.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as FacadePanoMeta[]).map((m) => { const [cx, cz] = city.projection.project(m.lat, m.lon); return { cx, cz, surface: m.surface }; });
  const targetOf = frontTargets(map, new Set(plan.map((m) => m.b)), sight), byTile = new Map<string, Placed[]>(), left: string[] = [], tmp = mkdtempSync(path.join(tmpdir(), "fronts-"));
  for (const m of plan) {
    const target = targetOf(m);
    if (!target) { left.push(`${m.id}: no wall to a street or canal`); continue; }
    execFileSync("dwebp", ["-quiet", path.join(fronts, `${m.id}.webp`), "-o", path.join(tmp, `${m.id}.png`)]);
    const loaded = loadRestoredPilotFacade(target.target, tmp, new Map([[m.b, m]]));
    unlinkSync(path.join(tmp, `${m.id}.png`));
    if (!loaded) { left.push(`${m.id}: refused by the picture check`); continue; }
    const c = map.buildings[m.b]!.centre, key = `t${Math.floor(c[0] / HOUSE_TILE)}_${Math.floor(c[1] / HOUSE_TILE)}`.replaceAll("-", "m");
    byTile.set(key, [...(byTile.get(key) ?? []), { ...target, fac: loaded.fac }]);
  }
  rmSync(tmp, { recursive: true });

  const before = JSON.parse(readFileSync(path.join(out, "manifest.json"), "utf8")) as PhotoFacadesManifest, fresh = new Set([...byTile.values()].flat().map((p) => p.target.buildingIndex));
  const kept = before.edges.filter((e) => !fresh.has(e.b) && !/^tm?\d/.test(e.z)), keptZones = new Set(kept.map((e) => e.z));
  for (const a of before.atlases) if (!keptZones.has(a.id)) for (const f of [a.file, a.phoneFile]) rmSync(path.join(out, f), { force: true });
  const atlases: PhotoFacadeAtlasEntry[] = before.atlases.filter((a) => keptZones.has(a.id)), edges = [...kept], colors: Record<string, readonly [number, number, number]> = {};
  for (const e of kept) colors[String(e.b)] = before.colors[String(e.b)]!;
  const weight = new Map<string, [number, number, number]>();
  for (const [tile, placed] of [...byTile].sort(([a], [b]) => a.localeCompare(b))) sheetsOf(placed).forEach((s, i) => {
    const id = i ? `${tile}_${i}` : tile, mine = edgesOf(s, id), rgba = drawSheet(s), pts = s.items.flatMap(({ p }) => [p.target.leftPt, p.target.rightPt]), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const near = saveWebp(rgba, s.width, s.height, path.join(out, `${id}.webp`), 80, false), far = saveWebp(rgba, s.width, s.height, path.join(out, `${id}_sm.webp`), 70, true), w = weight.get(tile) ?? [0, 0, 0];
    weight.set(tile, [w[0] + s.items.length, w[1] + near, w[2] + far]);
    atlases.push({ id, box: [r1(Math.min(...xs)), r1(Math.max(...xs)), r1(Math.min(...zs)), r1(Math.max(...zs))], file: `${id}.webp`, phoneFile: `${id}_sm.webp`, width: s.width, height: s.height });
    edges.push(...mine);
    for (const { p } of s.items) colors[String(p.target.buildingIndex)] = p.fac.wallRgb;
  });
  writeFileSync(path.join(out, "manifest.json"), JSON.stringify({ ...before, atlases, edges, colors } satisfies PhotoFacadesManifest));
  for (const [tile, [n, near, far]] of weight) console.log(`${tile}: ${n} houses, near ${Math.round(near / 1024)} KB, far ${Math.round(far / 1024)} KB`);
  const all = [...weight.values()].reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]);
  console.log(`${all[0]} new houses in ${weight.size} tiles, near ${(all[1] / 2 ** 20).toFixed(1)} MB, far ${(all[2] / 2 ** 20).toFixed(1)} MB; ${Object.keys(colors).length} houses in all; left out ${left.length}`);
  for (const l of left) console.log(`  ${l}`);
}

if (process.argv[1]?.endsWith("city-facades-pack.ts")) main();
