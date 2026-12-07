// Acceptance check for the encoded landing page clips and posters.
// Verifies <= 1.5 MB file budgets, 1080p codecs, real camera travel across each city
// (world path + frame-0 vs last-frame aligned scene displacement), visible mean brightness
// change across solar/weather arcs, and busy intersection traffic (rail/tram + multiple cars + pedestrians).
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
import {
  cameraPathDistance,
  LANDING_SHOTS,
  sampleCameraPath,
  type LandingCityId,
  type LandingShot,
} from "./landing-shots.ts";

const execFileAsync = promisify(execFile);
const mediaDir = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."), "website/public/landing");
const WIDTH = 1920;
const HEIGHT = 1080;
const MAX_VIDEO_BYTES = 1_500_000;
const MIN_WORLD_TRAVEL = 100;
const MIN_ALIGNED_SCENE_MAD = 12.0;
const MIN_LUMA_SWING = 8.0;
const MIN_INTERSECTION_RAIL_PX = 60;
const MIN_INTERSECTION_VEHICLES = 3;
const MIN_INTERSECTION_PEOPLE = 15;
const MIN_PERSON_PX = 10;

interface ProbeJson {
  streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; nb_read_frames?: string }[];
  format?: { duration?: string };
}

interface Blob {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  len: number;
  area: number;
}

interface TrafficWindow {
  label: "first" | "middle" | "last";
  frameIndex: number;
  panDx: number;
  panDy: number;
  maxVehicleLenPx: number;
  vehicleCount: number;
  peopleCount: number;
}

const cityBuilders: Record<LandingCityId, () => ReturnType<typeof berlinSociety>> = {
  berlin: berlinSociety,
  amsterdam: amsterdamSociety,
  paris: parisSociety,
  florence: florenceSociety,
  rome: romeSociety,
  athens: athensSociety,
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

function meanLuma(frame: Uint8Array): number {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < HEIGHT; y += 4) {
    const row = y * WIDTH;
    for (let x = 0; x < WIDTH; x += 4) {
      const i = (row + x) * 3;
      sum += 0.299 * frame[i]! + 0.587 * frame[i + 1]! + 0.114 * frame[i + 2]!;
      count++;
    }
  }
  return sum / Math.max(1, count);
}

// Minimum RGB Mean Absolute Difference between frame A and B across small pan shifts,
// normalized for global brightness shifts so pure lighting changes cannot spoof camera travel.
function minAlignedSceneMad(a: Uint8Array, b: Uint8Array): number {
  const meanA = meanLuma(a), meanB = meanLuma(b);
  const gain = meanA > 5 && meanB > 5 ? meanA / meanB : 1;
  const evalMad = (dx: number, dy: number, step: number): number => {
    let total = 0;
    let samples = 0;
    for (let y = 64; y < HEIGHT - 64; y += step) {
      for (let x = 64; x < WIDTH - 64; x += step) {
        const i1 = (y * WIDTH + x) * 3;
        const i2 = ((y + dy) * WIDTH + (x + dx)) * 3;
        total +=
          Math.abs(a[i1]! - Math.min(255, b[i2]! * gain)) +
          Math.abs(a[i1 + 1]! - Math.min(255, b[i2 + 1]! * gain)) +
          Math.abs(a[i1 + 2]! - Math.min(255, b[i2 + 2]! * gain));
        samples += 3;
      }
    }
    return total / Math.max(1, samples);
  };
  let bestDx = 0, bestDy = 0, bestMad = Infinity;
  for (let dy = -32; dy <= 32; dy += 8) {
    for (let dx = -48; dx <= 48; dx += 8) {
      const m = evalMad(dx, dy, 24);
      if (m < bestMad) { bestMad = m; bestDx = dx; bestDy = dy; }
    }
  }
  const cDx = bestDx, cDy = bestDy;
  for (let dy = cDy - 6; dy <= cDy + 6; dy += 2) {
    for (let dx = cDx - 6; dx <= cDx + 6; dx += 2) {
      const m = evalMad(dx, dy, 12);
      if (m < bestMad) bestMad = m;
    }
  }
  return bestMad;
}

function estimatePanShift(a: Uint8Array, b: Uint8Array): { dx: number; dy: number } {
  const evalSad = (dx: number, dy: number, step: number): number => {
    let total = 0;
    for (let y = 64; y < HEIGHT - 64; y += step) {
      for (let x = 64; x < WIDTH - 64; x += step) {
        const i1 = (y * WIDTH + x) * 3, i2 = ((y + dy) * WIDTH + (x + dx)) * 3;
        total += Math.abs(a[i1]! - b[i2]!) + Math.abs(a[i1 + 1]! - b[i2 + 1]!) + Math.abs(a[i1 + 2]! - b[i2 + 2]!);
      }
    }
    return total;
  };
  let bestDx = 0, bestDy = 0, bestCost = Infinity;
  for (let dy = -36; dy <= 36; dy += 4) {
    for (let dx = -56; dx <= 56; dx += 4) {
      const c = evalSad(dx, dy, 20);
      if (c < bestCost) { bestCost = c; bestDx = dx; bestDy = dy; }
    }
  }
  const cDx = bestDx, cDy = bestDy;
  for (let dy = cDy - 4; dy <= cDy + 4; dy++) {
    for (let dx = cDx - 4; dx <= cDx + 4; dx++) {
      const c = evalSad(dx, dy, 8);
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

function analyzeIntersectionTraffic(
  label: "first" | "middle" | "last",
  frameIndex: number,
  motionA: Uint8Array,
  motionB: Uint8Array,
  expectedRobotPx: number,
): TrafficWindow {
  const { dx, dy } = estimatePanShift(motionA, motionB);
  const s = 2, gw = WIDTH / s, gh = HEIGHT / s;
  const motionMask = new Uint8Array(gw * gh);
  const padG = Math.ceil(64 / s);

  for (let gy = padG; gy < gh - padG; gy++) {
    const y = gy * s;
    for (let gx = padG; gx < gw - padG; gx++) {
      const x = gx * s;
      if (minDiff5x5(motionA, motionB, x, y, dx, dy) >= 34) motionMask[gy * gw + gx] = 1;
    }
  }

  const cleanMotion = morphMask(morphMask(motionMask, gw, gh, 1, true), gw, gh, 2, false);
  const vehicleBlobs = findComponents(cleanMotion, gw, gh, s, 260)
    .filter((b) => b.len >= 22 && Math.min(b.w, b.h) >= 10 && b.area < 45000);
  const maxVehicleLenPx = vehicleBlobs.reduce((m, b) => Math.max(m, b.len), 0);

  const walkerBlobs = findComponents(motionMask, gw, gh, s, 28)
    .filter((b) => b.h >= MIN_PERSON_PX && b.h <= expectedRobotPx * 3.5 && b.w <= expectedRobotPx * 3.0);

  return {
    label,
    frameIndex,
    panDx: dx,
    panDy: dy,
    maxVehicleLenPx: Math.round(maxVehicleLenPx),
    vehicleCount: vehicleBlobs.length,
    peopleCount: walkerBlobs.length,
  };
}

function midRobotPx(shot: LandingShot): number {
  const scene = cityMapScene(cityBuilders[shot.city](), false, false);
  const mid = sampleCameraPath(shot.keyframes, 0.5);
  const cam = sceneCamera(scene.bounds, scene.height, { yaw: mid.yaw, tilt: mid.tilt, zoom: mid.zoom, orbitPan: { x: 0, y: 0 } }, WIDTH, HEIGHT);
  return 1.2 * RESIDENT_SCALE * cam.scale * Math.cos(mid.tilt);
}

async function main(): Promise<void> {
  const failures: string[] = [];

  for (const shot of LANDING_SHOTS) {
    const [avifStat, webpStat] = await Promise.all([
      stat(path.join(mediaDir, `${shot.id}.avif`)),
      stat(path.join(mediaDir, `${shot.id}.webp`)),
    ]);
    if (shot.kind === "still") {
      console.log(`[still] ${shot.id.padEnd(24)} avif=${(avifStat.size / 1024).toFixed(1)}KB webp=${(webpStat.size / 1024).toFixed(1)}KB`);
      continue;
    }

    const webmPath = path.join(mediaDir, `${shot.id}.webm`);
    const mp4Path = path.join(mediaDir, `${shot.id}.mp4`);
    const [webmStat, mp4Stat, webmInfo, mp4Info] = await Promise.all([
      stat(webmPath),
      stat(mp4Path),
      ffprobeVideo(webmPath),
      ffprobeVideo(mp4Path),
    ]);

    if (webmStat.size > MAX_VIDEO_BYTES) failures.push(`${shot.id}.webm exceeds 1.5 MB (${webmStat.size} B)`);
    if (mp4Stat.size > MAX_VIDEO_BYTES) failures.push(`${shot.id}.mp4 exceeds 1.5 MB (${mp4Stat.size} B)`);
    if (webmInfo.width !== WIDTH || webmInfo.height !== HEIGHT || mp4Info.width !== WIDTH || mp4Info.height !== HEIGHT) {
      failures.push(`${shot.id} not 1080p`);
    }
    if (webmInfo.audioStreams !== 0 || mp4Info.audioStreams !== 0) failures.push(`${shot.id} has audio stream`);
    if (webmInfo.durationSec < 5.9 || webmInfo.durationSec > 8.6) failures.push(`${shot.id}.webm duration ${webmInfo.durationSec}s`);

    const worldTravel = cameraPathDistance(shot.keyframes);
    const minTravel = Math.max(MIN_WORLD_TRAVEL, shot.minWorldTravel);
    if (worldTravel < minTravel) {
      failures.push(`${shot.id} camera travel ${worldTravel.toFixed(1)}u < ${minTravel}u`);
    }

    const total = Math.max(48, webmInfo.frameCount);
    const f0 = 0;
    const f25 = Math.floor(total * 0.25);
    const f50 = Math.floor(total * 0.5);
    const f75 = Math.floor(total * 0.75);
    const f100 = total - 1;
    const step = 10;
    const indices = [f0, f25, f50, f75, f100];
    if (shot.expectIntersectionTraffic) {
      indices.push(f0 + step, f50 + step, Math.max(0, f100 - step));
    }
    const frames = await decodeFramesRgb(webmPath, indices);

    const alignedMad = minAlignedSceneMad(frames.get(f0)!, frames.get(f100)!);
    if (alignedMad < MIN_ALIGNED_SCENE_MAD) {
      failures.push(`${shot.id} frame 0 vs last aligned scene MAD=${alignedMad.toFixed(1)} < ${MIN_ALIGNED_SCENE_MAD} (looks like pan in place)`);
    }

    const lumas = [f0, f25, f50, f75, f100].map((idx) => meanLuma(frames.get(idx)!));
    const lumaSwing = Math.max(...lumas) - Math.min(...lumas);
    if (shot.expectLightChange && lumaSwing < MIN_LUMA_SWING) {
      failures.push(`${shot.id} mean luma swing=${lumaSwing.toFixed(1)} < ${MIN_LUMA_SWING} (sun/light not visibly changing)`);
    }

    console.log(
      `[video] ${shot.id.padEnd(24)} webm=${(webmStat.size / 1e6).toFixed(2)}MB mp4=${(mp4Stat.size / 1e6).toFixed(2)}MB ` +
      `travel=${worldTravel.toFixed(0)}u sceneMAD=${alignedMad.toFixed(1)} ` +
      `luma=${lumas[0]!.toFixed(0)}->${lumas[2]!.toFixed(0)}->${lumas[4]!.toFixed(0)} (swing=${lumaSwing.toFixed(1)})`,
    );

    if (shot.expectIntersectionTraffic) {
      const robotPx = midRobotPx(shot);
      const windows: TrafficWindow[] = [
        analyzeIntersectionTraffic("first", f0, frames.get(f0)!, frames.get(f0 + step)!, robotPx),
        analyzeIntersectionTraffic("middle", f50, frames.get(f50)!, frames.get(f50 + step)!, robotPx),
        analyzeIntersectionTraffic("last", f100, frames.get(f100 - step)!, frames.get(f100)!, robotPx),
      ];
      const maxRailPx = Math.max(...windows.map((w) => w.maxVehicleLenPx));
      const maxVehicles = Math.max(...windows.map((w) => w.vehicleCount));
      const maxPeople = Math.max(...windows.map((w) => w.peopleCount));
      for (const w of windows) {
        console.log(`        ${w.label.padEnd(6)} (#${String(w.frameIndex).padStart(3)}) pan=(${w.panDx},${w.panDy}) maxVeh=${w.maxVehicleLenPx}px vehicles=${w.vehicleCount} movingPeople=${w.peopleCount}`);
      }
      if (maxRailPx < MIN_INTERSECTION_RAIL_PX) {
        failures.push(`${shot.id} intersection max train/tram length ${maxRailPx}px < ${MIN_INTERSECTION_RAIL_PX}px`);
      }
      if (maxVehicles < MIN_INTERSECTION_VEHICLES) {
        failures.push(`${shot.id} intersection max simultaneous moving vehicles ${maxVehicles} < ${MIN_INTERSECTION_VEHICLES}`);
      }
      if (maxPeople < MIN_INTERSECTION_PEOPLE) {
        failures.push(`${shot.id} intersection moving pedestrians ${maxPeople} < ${MIN_INTERSECTION_PEOPLE}`);
      }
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
