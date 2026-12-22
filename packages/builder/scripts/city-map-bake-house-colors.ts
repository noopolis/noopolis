// Bakes per-building median wall and trim colours for Amsterdam from city facade measurements,
// filling unmeasured houses from their own street's measured colour distribution (capped to photo saturation).
// Run: npx tsx packages/builder/scripts/city-map-bake-house-colors.ts --sources <manifest1.json> [manifest2.json ...]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { loadStreetData } from "../src/worlds/contract/index.ts";
import { cityMap, type MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";

type Rgb = readonly [number, number, number];
interface MeasuredColor { readonly wall: Rgb; readonly trim: Rgb }

const SKIP_USES = new Set(["houseboat", "church", "station", "ruin", "civic"]);
const DEFAULT_TRIM: Rgb = [214, 209, 196];
const WALL_CHROMA_SCALE = 0.76;
const MAX_WALL_SAT = 0.34;
const MAX_RED_SAT = 0.28;
const MAX_TRIM_SAT = 0.14;
const MIN_STREET_SAMPLES = 6;
const NEIGHBOR_RADIUS = 92; // ~220 m in city units (2.4 m / unit)

function clampByte(n: number): number {
  return Math.max(1, Math.min(255, Math.round(n)));
}

function capSaturation([r, g, b]: Rgb, maxSat: number): Rgb {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx <= 0) return [clampByte(r), clampByte(g), clampByte(b)];
  const sat = (mx - mn) / mx;
  if (sat <= maxSat) return [clampByte(r), clampByte(g), clampByte(b)];
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  const keep = maxSat / sat;
  return [
    clampByte(l + (r - l) * keep),
    clampByte(l + (g - l) * keep),
    clampByte(l + (b - l) * keep),
  ];
}

function cleanWall(rgb: Rgb): Rgb {
  const lum0 = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  // Gently dial back photo chroma because the city's sun lighting and tone curve add chroma on top.
  const softened: Rgb = [
    clampByte(lum0 + (rgb[0] - lum0) * WALL_CHROMA_SCALE),
    clampByte(lum0 + (rgb[1] - lum0) * WALL_CHROMA_SCALE),
    clampByte(lum0 + (rgb[2] - lum0) * WALL_CHROMA_SCALE),
  ];
  const isReddish = softened[0] > softened[1] + 14 && softened[0] > softened[2] + 20;
  // Cap reddish bricks tighter so strong wine-red never appears; keep natural brown, ochre, grey-brown, cream, dark green-black.
  const capped = capSaturation(softened, isReddish ? MAX_RED_SAT : MAX_WALL_SAT);
  // Keep luminance within natural photo range [48..204] (avoid pitch-black walls or blown white).
  const l = 0.299 * capped[0] + 0.587 * capped[1] + 0.114 * capped[2];
  if (l < 48) {
    const scale = 48 / Math.max(l, 1);
    return [clampByte(capped[0] * scale), clampByte(capped[1] * scale), clampByte(capped[2] * scale)];
  }
  if (l > 204) {
    const scale = 204 / l;
    return [clampByte(capped[0] * scale), clampByte(capped[1] * scale), clampByte(capped[2] * scale)];
  }
  return capped;
}

function cleanTrim(rgb: Rgb): Rgb {
  // Neutralize any sky-blue reflection bias in trim measurements (trim is cream, off-white, warm grey, or dark green-black).
  const r = rgb[0], g = rgb[1];
  const b = rgb[2] > r + 4 ? Math.round(r * 0.96 + g * 0.04) : rgb[2];
  const capped = capSaturation([r, g, b], MAX_TRIM_SAT);
  const l = 0.299 * capped[0] + 0.587 * capped[1] + 0.114 * capped[2];
  if (l < 52) return [54, 58, 52]; // classic dark Amsterdam green-black trim
  if (l > 224) {
    const s = 224 / l;
    return [clampByte(capped[0] * s), clampByte(capped[1] * s), clampByte(capped[2] * s)];
  }
  return capped;
}

function hashInt(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function distSqToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz;
  if (l2 < 1e-8) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
  const dx = px - (ax + t * vx), dz = pz - (az + t * vz);
  return dx * dx + dz * dz;
}

function loadMeasured(paths: readonly string[]): Map<number, MeasuredColor> {
  const out = new Map<number, MeasuredColor>();
  for (const file of paths) {
    const raw = JSON.parse(readFileSync(file, "utf8")) as {
      colors?: Record<string, number[]>;
      edges?: { b: number; rgb?: number[]; trim?: number[] }[];
    };
    const trims = new Map<number, Rgb>();
    for (const e of raw.edges ?? []) {
      if (e.trim && e.trim.length >= 3) trims.set(e.b, cleanTrim([e.trim[0]!, e.trim[1]!, e.trim[2]!]));
      if (e.rgb && e.rgb.length >= 3) {
        const wall = cleanWall([e.rgb[0]!, e.rgb[1]!, e.rgb[2]!]);
        const trim = trims.get(e.b) ?? out.get(e.b)?.trim ?? DEFAULT_TRIM;
        out.set(e.b, { wall, trim });
      }
    }
    for (const [k, rgb] of Object.entries(raw.colors ?? {})) {
      if (rgb.length < 3) continue;
      const id = Number(k);
      const wall = cleanWall([rgb[0]!, rgb[1]!, rgb[2]!]);
      const trim = trims.get(id) ?? out.get(id)?.trim ?? DEFAULT_TRIM;
      out.set(id, { wall, trim });
    }
  }
  return out;
}

function jitterColor([r, g, b]: Rgb, seed: number, range: number): Rgb {
  const d = ((hashInt(seed) % (range * 2 + 1)) - range);
  return [clampByte(r + d), clampByte(g + d), clampByte(b + Math.round(d * 0.85))];
}

function shouldPaint(b: MapBuilding): boolean {
  if (b.outline || b.hidden || b.shed) return false;
  return !SKIP_USES.has(b.use);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const srcIdx = args.indexOf("--sources");
  const sources = srcIdx >= 0 ? args.slice(srcIdx + 1).filter((a) => !a.startsWith("--")) : [];
  if (!sources.length) {
    console.error("Usage: npx tsx packages/builder/scripts/city-map-bake-house-colors.ts --sources <manifest1.json> [manifest2.json]");
    process.exit(1);
  }

  await loadStreetData(amsterdamSociety());
  const map = cityMap("amsterdam");
  const measured = loadMeasured(sources);

  // Spatial grid of street way segments for fast nearest-street lookup per building.
  const CELL = 24;
  interface Seg { key: string; ax: number; az: number; bx: number; bz: number }
  const wayGrid = new Map<string, Seg[]>();
  const addSeg = (gx: number, gz: number, seg: Seg): void => {
    const k = `${gx},${gz}`;
    let list = wayGrid.get(k);
    if (!list) wayGrid.set(k, (list = []));
    list.push(seg);
  };
  for (let wi = 0; wi < map.ways.length; wi++) {
    const w = map.ways[wi]!;
    const key = w.name ? `name:${w.name}` : `way:${wi}`;
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i]!, b = w.points[i + 1]!;
      const seg: Seg = { key, ax: a[0], az: a[1], bx: b[0], bz: b[1] };
      const x0 = Math.floor(Math.min(a[0], b[0]) / CELL), x1 = Math.floor(Math.max(a[0], b[0]) / CELL);
      const z0 = Math.floor(Math.min(a[1], b[1]) / CELL), z1 = Math.floor(Math.max(a[1], b[1]) / CELL);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) addSeg(gx, gz, seg);
    }
  }

  function nearestStreetKey(x: number, z: number): string {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    let bestD2 = Infinity, bestKey = "global";
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const list = wayGrid.get(`${gx + dx},${gz + dz}`);
        if (!list) continue;
        for (const s of list) {
          const d2 = distSqToSegment(x, z, s.ax, s.az, s.bx, s.bz);
          if (d2 < bestD2) { bestD2 = d2; bestKey = s.key; }
        }
      }
    }
    return bestKey;
  }

  // Group measured houses by their street key and record spatial positions for nearby fallback.
  const streetPools = new Map<string, MeasuredColor[]>();
  const measuredPts: { x: number; z: number; color: MeasuredColor }[] = [];
  const globalPool: MeasuredColor[] = [];
  for (const b of map.buildings) {
    const m = measured.get(b.index);
    if (!m) continue;
    const sk = nearestStreetKey(b.centre[0], b.centre[1]);
    let pool = streetPools.get(sk);
    if (!pool) streetPools.set(sk, (pool = []));
    pool.push(m);
    measuredPts.push({ x: b.centre[0], z: b.centre[1], color: m });
    globalPool.push(m);
  }

  const count = map.buildings.length;
  const wallBuf = new Uint8Array(count * 3);
  const trimBuf = new Uint8Array(count * 3);
  let painted = 0, directMeasured = 0, fromStreet = 0, fromNearby = 0, fromGlobal = 0;

  for (const b of map.buildings) {
    if (!shouldPaint(b)) continue;
    let chosen = measured.get(b.index);
    if (chosen) {
      directMeasured++;
    } else {
      const sk = nearestStreetKey(b.centre[0], b.centre[1]);
      const sp = streetPools.get(sk);
      if (sp && sp.length >= MIN_STREET_SAMPLES) {
        const pick = sp[hashInt(b.index * 31 + 7) % sp.length]!;
        chosen = { wall: jitterColor(pick.wall, b.index * 17 + 3, 5), trim: pick.trim };
        fromStreet++;
      } else {
        const near: MeasuredColor[] = [];
        const r2 = NEIGHBOR_RADIUS * NEIGHBOR_RADIUS;
        for (const pt of measuredPts) {
          const dx = pt.x - b.centre[0], dz = pt.z - b.centre[1];
          if (dx * dx + dz * dz <= r2) near.push(pt.color);
        }
        const pool = near.length >= MIN_STREET_SAMPLES ? near : globalPool;
        const pick = pool[hashInt(b.index * 37 + 13) % pool.length]!;
        chosen = { wall: jitterColor(pick.wall, b.index * 19 + 5, 5), trim: pick.trim };
        if (pool === near) fromNearby++;
        else fromGlobal++;
      }
    }
    const o = b.index * 3;
    wallBuf[o] = chosen.wall[0]; wallBuf[o + 1] = chosen.wall[1]; wallBuf[o + 2] = chosen.wall[2];
    trimBuf[o] = chosen.trim[0]; trimBuf[o + 1] = chosen.trim[1]; trimBuf[o + 2] = chosen.trim[2];
    painted++;
  }

  const outPath = path.resolve("packages/registry/cities/amsterdam/house-colors.json");
  mkdirSync(path.dirname(outPath), { recursive: true });
  const payload = {
    version: 1,
    count,
    wall: Buffer.from(wallBuf).toString("base64"),
    trim: Buffer.from(trimBuf).toString("base64"),
  };
  const json = JSON.stringify(payload);
  writeFileSync(outPath, json);
  console.log(`Wrote ${outPath} (${(json.length / 1024).toFixed(1)} KB raw)`);
  console.log({ count, painted, directMeasured, fromStreet, fromNearby, fromGlobal, streetPools: streetPools.size });
}

main();
