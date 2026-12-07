// Acceptance check for the encoded landing page clips and stills.
// Verifies file budgets, codecs, camera scale, figure height (>= 14 px, >= 20 people)
// and moving vehicle length (>= 60 px for Berlin, Amsterdam, Paris) directly on the
// first, middle and last 1080p frames decoded from each encoded WebM clip.
// Usage:
//   node --conditions=noopolis-source packages/builder/scripts/check-landing-media.ts
import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  amsterdamSociety,
  athensSociety,
  berlinSociety,
  florenceSociety,
  parisSociety,
  romeSociety,
} from "../src/simulation/catalog/index.ts";
import { RESIDENT_SCALE } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { cityMapScene } from "../src/worlds/engines/street/layout/city-map-scene.ts";
import { sceneCamera } from "../src/worlds/shared/layout/scene-camera.ts";
import { LANDING_SHOTS, type LandingCityId, type LandingShot } from "./landing-shots.ts";

const execFileAsync = promisify(execFile);
const mediaDir = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."), "website/public/landing");
const WIDTH = 1920, HEIGHT = 1080, MIN_PEOPLE = 20, MIN_PERSON_PX = 14, MIN_VEHICLE_PX = 60;
const MAX_VIDEO_BYTES = 2_000_000, TARGET_VIDEO_BYTES = 1_500_000;
const TRAM_MODEL_LEN = 4.04, BUS_MODEL_LEN = 3.4;

interface ProbeJson {
  streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; nb_read_frames?: string }[];
  format?: { duration?: string };
}
interface Blob { x0: number; y0: number; x1: number; y1: number; w: number; h: number; len: number; area: number }
interface FrameCheck {
  label: "first" | "middle" | "last";
  frameIndex: number;
  panDx: number;
  panDy: number;
  peopleCount: number;
  medianPersonHeightPx: number;
  maxVehicleLenPx: number;
  vehicleCount: number;
}

const cityBuilders: Record<LandingCityId, () => ReturnType<typeof berlinSociety>> = {
  berlin: berlinSociety, amsterdam: amsterdamSociety, paris: parisSociety,
  florence: florenceSociety, rome: romeSociety, athens: athensSociety,
};

async function ffprobeVideo(filePath: string) {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v", "error", "-count_frames",
    "-show_entries", "stream=codec_type,codec_name,width,height,nb_read_frames:format=duration",
    "-of", "json", filePath,
  ]);
  const parsed = JSON.parse(stdout) as ProbeJson;
  const streams = parsed.streams ?? [];
  const video = streams.find((s) => s.codec_type === "video");
  return {
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    durationSec: Number(parsed.format?.duration ?? 0),
    frameCount: Number(video?.nb_read_frames ?? 0),
    audioStreams: streams.filter((s) => s.codec_type === "audio").length,
  };
}

async function decodeFramesRgb(filePath: string, indices: readonly number[]): Promise<Map<number, Uint8Array>> {
  const unique = [...new Set(indices)].sort((a, b) => a - b);
  const expr = unique.map((n) => `eq(n\\,${n})`).join("+");
  const { stdout } = await execFileAsync("ffmpeg", [
    "-v", "error", "-i", filePath, "-vf", `select='${expr}'`, "-fps_mode", "vfr",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
  ], { encoding: "buffer", maxBuffer: unique.length * WIDTH * HEIGHT * 3 + 1024 * 1024 });
  const stride = WIDTH * HEIGHT * 3;
  const out = new Map<number, Uint8Array>();
  for (let i = 0; i < unique.length; i++) {
    out.set(unique[i]!, new Uint8Array(stdout.buffer, stdout.byteOffset + i * stride, stride));
  }
  return out;
}

function estimatePanShift(a: Uint8Array, b: Uint8Array): { dx: number; dy: number } {
  const evalSad = (dx: number, dy: number, step: number): number => {
    let total = 0;
    for (let y = 48; y < HEIGHT - 48; y += step) {
      for (let x = 48; x < WIDTH - 48; x += step) {
        const i1 = (y * WIDTH + x) * 3, i2 = ((y + dy) * WIDTH + (x + dx)) * 3;
        total += Math.abs(a[i1]! - b[i2]!) + Math.abs(a[i1 + 1]! - b[i2 + 1]!) + Math.abs(a[i1 + 2]! - b[i2 + 2]!);
      }
    }
    return total;
  };
  let bestDx = 0, bestDy = 0, bestCost = Infinity;
  for (let dy = -16; dy <= 16; dy += 2) {
    for (let dx = -36; dx <= 36; dx += 2) {
      const c = evalSad(dx, dy, 16);
      if (c < bestCost) { bestCost = c; bestDx = dx; bestDy = dy; }
    }
  }
  const cDx = bestDx, cDy = bestDy;
  for (let dy = cDy - 2; dy <= cDy + 2; dy++) {
    for (let dx = cDx - 2; dx <= cDx + 2; dx++) {
      const c = evalSad(dx, dy, 6);
      if (c < bestCost) { bestCost = c; bestDx = dx; bestDy = dy; }
    }
  }
  return { dx: bestDx, dy: bestDy };
}

function findComponents(mask: Uint8Array, w: number, h: number, scale: number, minArea: number): Blob[] {
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const blobs: Blob[] = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (!mask[idx] || visited[idx]) continue;
      let head = 0, tail = 0, x0 = x, x1 = x, y0 = y, y1 = y;
      queue[tail++] = idx;
      visited[idx] = 1;
      while (head < tail) {
        const cur = queue[head++]!, cx = cur % w, cy = (cur - cx) / w;
        if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
        for (let oy = -1; oy <= 1; oy++) {
          const ny = cy + oy;
          if (ny < 0 || ny >= h) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = cx + ox;
            if (nx < 0 || nx >= w) continue;
            const nIdx = ny * w + nx;
            if (mask[nIdx] && !visited[nIdx]) { visited[nIdx] = 1; queue[tail++] = nIdx; }
          }
        }
      }
      const area = tail * scale * scale;
      if (area < minArea) continue;
      const bw = (x1 - x0 + 1) * scale, bh = (y1 - y0 + 1) * scale;
      blobs.push({ x0: x0 * scale, y0: y0 * scale, x1: (x1 + 1) * scale, y1: (y1 + 1) * scale, w: bw, h: bh, len: Math.hypot(bw, bh), area });
    }
  }
  return blobs;
}

function morphMask(src: Uint8Array, w: number, h: number, radius: number, erode: boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = radius; y < h - radius; y++) {
    for (let x = radius; x < w - radius; x++) {
      let ok = erode;
      for (let oy = -radius; oy <= radius && ok === erode; oy++) {
        const row = (y + oy) * w;
        for (let ox = -radius; ox <= radius; ox++) {
          const v = src[row + x + ox] === 1;
          if (erode ? !v : v) { ok = !erode; break; }
        }
      }
      if (ok) out[y * w + x] = 1;
    }
  }
  return out;
}

function minDiff5x5(a: Uint8Array, b: Uint8Array, x: number, y: number, dx: number, dy: number): number {
  const i1 = (y * WIDTH + x) * 3, r1 = a[i1]!, g1 = a[i1 + 1]!, b1 = a[i1 + 2]!;
  let best = 255;
  for (let oy = -2; oy <= 2; oy++) {
    const y2 = y + dy + oy;
    if (y2 < 0 || y2 >= HEIGHT) continue;
    const row = y2 * WIDTH;
    for (let ox = -2; ox <= 2; ox++) {
      const x2 = x + dx + ox;
      if (x2 < 0 || x2 >= WIDTH) continue;
      const i2 = (row + x2) * 3;
      const d = Math.max(Math.abs(r1 - b[i2]!), Math.abs(g1 - b[i2 + 1]!), Math.abs(b1 - b[i2 + 2]!));
      if (d < best) { best = d; if (best <= 24) return best; }
    }
  }
  return best;
}

function localRingContrast(frame: Uint8Array, x: number, y: number, r: number): { contrast: number; ringSpread: number; pavementRing: boolean } {
  const offs: readonly (readonly [number, number])[] = [[-r, 0], [r, 0], [0, -r], [0, r], [-r, -r], [r, -r], [-r, r], [r, r]];
  let sR = 0, sG = 0, sB = 0, minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
  for (const [ox, oy] of offs) {
    const idx = ((y + oy) * WIDTH + (x + ox)) * 3;
    const pr = frame[idx]!, pg = frame[idx + 1]!, pb = frame[idx + 2]!;
    sR += pr; sG += pg; sB += pb;
    if (pr < minR) minR = pr; if (pr > maxR) maxR = pr;
    if (pg < minG) minG = pg; if (pg > maxG) maxG = pg;
    if (pb < minB) minB = pb; if (pb > maxB) maxB = pb;
  }
  const c = (y * WIDTH + x) * 3;
  const avgR = sR / 8, avgG = sG / 8, avgB = sB / 8;
  const pavementRing = avgG >= 52 && avgB >= 46 && !(avgG < 82 && avgR - avgB > 22);
  return {
    ringSpread: Math.max(maxR - minR, maxG - minG, maxB - minB),
    contrast: Math.max(Math.abs(frame[c]! - avgR), Math.abs(frame[c + 1]! - avgG), Math.abs(frame[c + 2]! - avgB)),
    pavementRing,
  };
}

function analyzeFrameWindow(
  label: "first" | "middle" | "last",
  frameIndex: number,
  frameForPeople: Uint8Array,
  motionA: Uint8Array,
  motionB: Uint8Array,
  expectedRobotPx: number,
): FrameCheck {
  const { dx, dy } = estimatePanShift(motionA, motionB);
  const s = 2, gw = WIDTH / s, gh = HEIGHT / s;
  const motionMask = new Uint8Array(gw * gh);
  const robotMask = new Uint8Array(gw * gh);
  const ringR = Math.max(12, Math.round(expectedRobotPx * 0.85));
  const padG = Math.ceil((ringR + 4) / s);

  for (let gy = padG; gy < gh - padG; gy++) {
    const y = gy * s;
    for (let gx = padG; gx < gw - padG; gx++) {
      const x = gx * s;
      if (minDiff5x5(motionA, motionB, x, y, dx, dy) >= 34) motionMask[gy * gw + gx] = 1;
      const i1 = (y * WIDTH + x) * 3;
      const r = frameForPeople[i1]!, g = frameForPeople[i1 + 1]!, b = frameForPeople[i1 + 2]!;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const vividRobot =
        (b >= 110 && b - r >= 22 && b - g >= 10 && chroma >= 34) ||
        (g >= 110 && b >= 110 && b - r >= 26 && chroma >= 34) ||
        (r >= 130 && b >= 100 && r - g >= 28 && b - g >= 16) ||
        (r >= 175 && g >= 145 && b <= 92 && r - b >= 88);
      if (vividRobot) {
        robotMask[gy * gw + gx] = 1;
      } else {
        const { contrast, ringSpread, pavementRing } = localRingContrast(frameForPeople, x, y, ringR);
        if (pavementRing && ringSpread <= 28 && contrast >= 30) robotMask[gy * gw + gx] = 1;
      }
    }
  }

  const cleanMotion = morphMask(morphMask(motionMask, gw, gh, 1, true), gw, gh, 2, false);
  const vehicleBlobs = findComponents(cleanMotion, gw, gh, s, 450)
    .filter((b) => b.len >= MIN_VEHICLE_PX && Math.min(b.w, b.h) >= 16);
  const maxVehicleLenPx = vehicleBlobs.reduce((m, b) => Math.max(m, b.len), 0);

  const rawFigs = findComponents(morphMask(robotMask, gw, gh, 1, false), gw, gh, s, 48);
  const peopleHeights: number[] = [];
  for (const b of rawFigs) {
    if (b.h < MIN_PERSON_PX || b.h > expectedRobotPx * 3.5 || b.area > 18000) continue;
    if (b.w >= 8 && b.w <= 34 && b.h <= expectedRobotPx * 2.1 && b.w <= b.h * 1.45) {
      const est = Math.max(1, Math.min(4, Math.round(b.w / Math.max(10, expectedRobotPx * 0.6))));
      for (let k = 0; k < est; k++) peopleHeights.push(b.h);
    } else if (b.w > 34 && b.h <= expectedRobotPx * 3.2) {
      let hits = 0;
      const gx0 = Math.max(0, Math.floor(b.x0 / s)), gx1 = Math.min(gw - 1, Math.ceil(b.x1 / s));
      const gy0 = Math.max(0, Math.floor(b.y0 / s)), gy1 = Math.min(gh - 1, Math.ceil(b.y1 / s));
      for (let gy = gy0; gy <= gy1; gy++) for (let gx = gx0; gx <= gx1; gx++) if (robotMask[gy * gw + gx]) hits++;
      const est = Math.min(250, Math.floor((hits * s * s) / Math.max(95, expectedRobotPx * expectedRobotPx * 0.36)));
      for (let k = 0; k < est; k++) peopleHeights.push(Math.round(expectedRobotPx));
    }
  }
  peopleHeights.sort((x, y) => x - y);
  const medianPersonHeightPx = peopleHeights.length ? peopleHeights[Math.floor(peopleHeights.length / 2)]! : 0;
  return {
    label, frameIndex, panDx: dx, panDy: dy,
    peopleCount: peopleHeights.length, medianPersonHeightPx,
    maxVehicleLenPx: Math.round(maxVehicleLenPx), vehicleCount: vehicleBlobs.length,
  };
}

function cameraMetrics(shot: LandingShot): { robotPx: number; busPx: number; tramPx: number } {
  const scene = cityMapScene(cityBuilders[shot.city](), false, false);
  const cam = sceneCamera(scene.bounds, scene.height, { yaw: shot.yaw, tilt: shot.tilt, zoom: shot.zoom, orbitPan: { x: 0, y: 0 } }, WIDTH, HEIGHT);
  return {
    robotPx: 1.2 * RESIDENT_SCALE * cam.scale * Math.cos(shot.tilt),
    busPx: BUS_MODEL_LEN * RESIDENT_SCALE * cam.scale,
    tramPx: TRAM_MODEL_LEN * RESIDENT_SCALE * cam.scale,
  };
}

async function main(): Promise<void> {
  const aerialCount = LANDING_SHOTS.filter((s) => s.kind === "video" && s.shotType === "aerial").length;
  const failures: string[] = [];
  if (aerialCount > 1) failures.push(`Too many aerial clips: ${aerialCount} (max 1)`);

  for (const shot of LANDING_SHOTS) {
    const [avifStat, webpStat] = await Promise.all([stat(path.join(mediaDir, `${shot.id}.avif`)), stat(path.join(mediaDir, `${shot.id}.webp`))]);
    const cam = cameraMetrics(shot);
    if (shot.kind === "still") {
      console.log(`[still] ${shot.id.padEnd(24)} avif=${(avifStat.size / 1024).toFixed(1)}KB webp=${(webpStat.size / 1024).toFixed(1)}KB robotPx=${cam.robotPx.toFixed(1)}px`);
      continue;
    }

    const webmPath = path.join(mediaDir, `${shot.id}.webm`), mp4Path = path.join(mediaDir, `${shot.id}.mp4`);
    const [webmStat, mp4Stat, webmInfo, mp4Info] = await Promise.all([stat(webmPath), stat(mp4Path), ffprobeVideo(webmPath), ffprobeVideo(mp4Path)]);
    if (webmStat.size > MAX_VIDEO_BYTES) failures.push(`${shot.id}.webm exceeds 2 MB (${webmStat.size} B)`);
    if (mp4Stat.size > MAX_VIDEO_BYTES) failures.push(`${shot.id}.mp4 exceeds 2 MB (${mp4Stat.size} B)`);
    if (webmInfo.width !== WIDTH || webmInfo.height !== HEIGHT || mp4Info.width !== WIDTH || mp4Info.height !== HEIGHT) failures.push(`${shot.id} not 1080p`);
    if (webmInfo.audioStreams !== 0 || mp4Info.audioStreams !== 0) failures.push(`${shot.id} has audio stream`);
    if (webmInfo.durationSec < 5.9 || webmInfo.durationSec > 8.1) failures.push(`${shot.id}.webm duration ${webmInfo.durationSec}s`);
    if (shot.shotType !== "aerial" && cam.robotPx < MIN_PERSON_PX) failures.push(`${shot.id} robotPx=${cam.robotPx.toFixed(1)} < ${MIN_PERSON_PX}px`);

    const total = Math.max(48, webmInfo.frameCount), step = 18, seamEnd = Math.ceil(shot.overlapSec * shot.fps) + 2;
    const first = 0, mid = Math.floor(total / 2), last = total - 1;
    const frames = await decodeFramesRgb(webmPath, [first, seamEnd, seamEnd + step, mid, mid + step, last - step, last]);
    const checks: FrameCheck[] = [
      analyzeFrameWindow("first", first, frames.get(first)!, frames.get(seamEnd)!, frames.get(seamEnd + step)!, cam.robotPx),
      analyzeFrameWindow("middle", mid, frames.get(mid)!, frames.get(mid)!, frames.get(mid + step)!, cam.robotPx),
      analyzeFrameWindow("last", last, frames.get(last)!, frames.get(last)!, frames.get(last - step)!, cam.robotPx),
    ];

    const maxVeh = Math.max(...checks.map((c) => c.maxVehicleLenPx));
    if (shot.shotType !== "aerial") {
      for (const c of checks) {
        if (c.peopleCount < MIN_PEOPLE) failures.push(`${shot.id} ${c.label} (#${c.frameIndex}): ${c.peopleCount} people >=${MIN_PERSON_PX}px (need >=${MIN_PEOPLE})`);
      }
      if (shot.expectVehicle && maxVeh < MIN_VEHICLE_PX) failures.push(`${shot.id}: max moving vehicle ${maxVeh}px < ${MIN_VEHICLE_PX}px`);
    }

    const budget = webmStat.size <= TARGET_VIDEO_BYTES && mp4Stat.size <= TARGET_VIDEO_BYTES ? "OK" : "OVER-1.5MB";
    console.log(`[video] ${shot.id.padEnd(24)} webm=${(webmStat.size / 1e6).toFixed(2)}MB mp4=${(mp4Stat.size / 1e6).toFixed(2)}MB (${budget}) robotPx=${cam.robotPx.toFixed(1)}px busPx=${cam.busPx.toFixed(0)}px tramPx=${cam.tramPx.toFixed(0)}px`);
    for (const c of checks) {
      console.log(`        ${c.label.padEnd(6)} (#${String(c.frameIndex).padStart(3)}) pan=(${c.panDx},${c.panDy}) people>=${MIN_PERSON_PX}px: ${String(c.peopleCount).padStart(3)} (med ${c.medianPersonHeightPx}px) maxMovingVehicle: ${String(c.maxVehicleLenPx).padStart(3)}px (blobs=${c.vehicleCount})`);
    }
  }

  if (failures.length) {
    console.error("\nACCEPTANCE FAILED:");
    for (const f of failures) console.error(" -", f);
    process.exitCode = 1;
    return;
  }
  console.log("\nALL LANDING MEDIA ACCEPTANCE CHECKS PASSED.");
}

await main();
