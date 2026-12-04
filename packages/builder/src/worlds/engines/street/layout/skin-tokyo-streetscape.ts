// Tokyo streetscape geometry: charcoal asphalt, bright-white crosswalk stop bars & diamond warnings,
// yellow tenji tactile paving, silver LED street poles, concrete canal embankments, Yamanote bridges,
// and sakura / Japanese maple / ginkgo foliage palette.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { pavingBox, pavingGround } from "./street-paving.ts";

export const TOKYO_ROAD = "#3d4248";
export const TOKYO_MARK = "#f4f6f8";
export const TOKYO_SIDEWALK = "#c9cdd2";
export const TOKYO_CROSSING = "#f5f7fa";
export const TOKYO_BAY = "#e8ecf0";
export const TOKYO_TENJI = "#e8c640";
export const TOKYO_YAMANOTE_GREEN = "#7eb842";
export const TOKYO_YAMANOTE_SILVER = "#cfd5da";
export const TOKYO_FOLIAGE = ["#f2bfd0", "#7aa66a", "#f7d4df", "#e2b94c", "#66946b", "#d97c46"];

/** Concrete Tokyo canal embankment with galvanized steel guardrails. */
export function tokyoCanalQuay(
  m: CitySolids,
  ch: number,
  half: number,
  b: number,
  t: number,
  crossZ: readonly number[],
  dockZs: readonly number[],
): void {
  const cz = (b + t) / 2;
  const span = t - b;
  for (const side of [-1, 1] as const) {
    m.box(ch + side * (half + 0.08), 0.05, cz, 0.95, 0.25, span, "#a2a9b1");
    pavingGround(m, ch + side * (half + 0.14), cz, 0.78, span, 0.302, TOKYO_SIDEWALK);
    m.box(ch + side * (half - 0.45), 0.065, cz, 0.19, 0.245, span, "#8b929a");
    m.ground(ch + side * (half - 0.45), cz, 0.17, span, 0.312, "#d8dde2");
    const bx = ch + side * (half - 0.31);
    for (let z = b + 1.1; z < t - 1.0; z += 3.1) {
      if (crossZ.some((bz) => Math.abs(z - bz) < 2.35)) continue;
      if (dockZs.some((dz) => Math.abs(z - dz) < 1.25)) continue;
      m.box(bx, 0.305, z, 0.08, 0.46, 0.08, "#e6eaee");
      m.box(bx, 0.68, z, 0.086, 0.06, 0.086, TOKYO_YAMANOTE_GREEN);
    }
  }
}

/** Concrete Tokyo canal bridge with charcoal asphalt deck and Yamanote silver-and-green railings. */
export function tokyoCanalBridge(
  m: CitySolids,
  ch: number,
  z: number,
  b: number,
  channelWidth: number,
  road: string,
): void {
  const span = channelWidth + 1.32;
  const northHalf = Math.min(1.8, z - b - 0.03);
  const southHalf = 1.8;
  m.box(ch, 0.085, z + (southHalf - northHalf) / 2, span, 0.25, northHalf + southHalf, "#b9c0c8");
  pavingGround(m, ch, z, span + 0.04, 2.16, 0.345, road);
  const railSpan = span - 0.14;
  const posts = Math.max(4, Math.round(railSpan / 1.35));
  for (const rz of [z - northHalf + 0.06, z + southHalf - 0.06]) {
    m.box(ch, 0.335, rz, railSpan, 0.065, 0.1, TOKYO_YAMANOTE_SILVER);
    m.box(ch, 0.76, rz, railSpan, 0.044, 0.045, TOKYO_YAMANOTE_SILVER);
    m.box(ch, 0.56, rz, railSpan, 0.042, 0.03, TOKYO_YAMANOTE_GREEN);
    for (let i = 0; i <= posts; i++) {
      const px = ch - railSpan / 2 + (i * railSpan) / posts;
      const end = i === 0 || i === posts;
      m.box(px, end ? 0.335 : 0.39, rz, end ? 0.08 : 0.042, end ? 0.48 : 0.39, end ? 0.08 : 0.042, TOKYO_YAMANOTE_SILVER);
    }
  }
}

/** Clean concrete Tokyo tree-pit surround. */
export function tokyoTreePit(m: CitySolids, x: number, base: number, z: number, size: number): void {
  const s = Math.min(size, 1.08);
  m.box(x, base, z, 0.84 * s, 0.026, 0.84 * s, "#b2b8c0");
  m.box(x, base + 0.004, z, 0.64 * s, 0.027, 0.64 * s, "#52585e");
}

/** Clean grey concrete tiled Tokyo block base, internal alley paving and yellow tenji tactile curb strips. */
export function tokyoBlockBase(m: CitySolids, x: number, z: number, w: number, d: number, road: string): void {
  pavingBox(m, x, 0.04, z, w, 0.22, d, TOKYO_SIDEWALK);
  pavingGround(m, x, z, w - 0.55, d - 0.56, 0.274, "#bfc5cc");
  pavingGround(m, x, z, w - 0.1, 2.52, 0.283, "#d2d6dc");
  pavingGround(m, x, z, w + 0.12, 1.65, 0.29, road);
  for (const side of [-1, 1] as const) {
    m.ground(x, z + side * (d / 2 - 0.18), w - 0.7, 0.13, 0.278, TOKYO_TENJI);
    m.ground(x + side * (w / 2 - 0.18), z, 0.13, d - 0.7, 0.278, TOKYO_TENJI);
  }
}

/** Crisp bright-white Japanese stop bars, diamond pedestrian warnings and yellow tenji approach blocks at crossings. */
export function tokyoCrossingMarkings(
  m: CitySolids,
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  roadHeight?: (x: number, z: number) => number,
): void {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dz);
  if (len < 0.8) return;
  const ux = dx / len;
  const uz = dz / len;
  const rx = -uz;
  const rz = ux;
  const mx = (from[0] + to[0]) / 2;
  const mz = (from[2] + to[2]) / 2;
  const yAt = (px: number, pz: number): number => (roadHeight ? roadHeight(px, pz) : from[1]) + 0.014;

  for (const end of [from, to]) {
    const dir = end === from ? -1 : 1;
    const tx = end[0] + ux * dir * 0.14;
    const tz = end[2] + uz * dir * 0.14;
    const ty = end[1] + 0.016;
    const w = 0.22;
    const h = 0.82;
    m.face([
      [tx - ux * w / 2 - rx * h / 2, ty, tz - uz * w / 2 - rz * h / 2],
      [tx + ux * w / 2 - rx * h / 2, ty, tz + uz * w / 2 - rz * h / 2],
      [tx + ux * w / 2 + rx * h / 2, ty, tz + uz * w / 2 + rz * h / 2],
      [tx - ux * w / 2 + rx * h / 2, ty, tz - uz * w / 2 + rz * h / 2],
    ], TOKYO_TENJI);
  }

  for (const side of [-1, 1] as const) {
    const bx = mx + rx * side * 0.95;
    const bz = mz + rz * side * 0.95;
    const by = yAt(bx, bz);
    const barLen = Math.max(0.8, len * 0.42);
    const barW = 0.16;
    m.face([
      [bx - ux * barLen / 2 - rx * barW / 2, by, bz - uz * barLen / 2 - rz * barW / 2],
      [bx + ux * barLen / 2 - rx * barW / 2, by, bz + uz * barLen / 2 - rz * barW / 2],
      [bx + ux * barLen / 2 + rx * barW / 2, by, bz + uz * barLen / 2 + rz * barW / 2],
      [bx - ux * barLen / 2 + rx * barW / 2, by, bz - uz * barLen / 2 + rz * barW / 2],
    ], TOKYO_CROSSING);

    const cx = mx + rx * side * 1.95;
    const cz = mz + rz * side * 1.95;
    const cy = yAt(cx, cz);
    const dLong = 0.46;
    const dWide = 0.24;
    m.face([
      [cx + rx * dLong, cy, cz + rz * dLong],
      [cx + ux * dWide, cy, cz + uz * dWide],
      [cx - rx * dLong, cy, cz - rz * dLong],
      [cx - ux * dWide, cy, cz - uz * dWide],
    ], TOKYO_CROSSING);
  }
}

/** Sleek modern silver Japanese utility/LED street lamp pole. */
export function tokyoLampPost(
  m: CitySolids,
  base: readonly [number, number, number],
  scale: number,
  nx: number,
  nz: number,
): void {
  const [x, y, z] = base;
  const box = (height: number, offset: number, w: number, h: number, d: number, ink: string | { hex: string; emissive: true }) =>
    m.box(x + offset * scale * nx, y + height * scale, z + offset * scale * nz,
      (nx ? d : w) * scale, h * scale, (nx ? w : d) * scale, ink);
  box(0, 0, 0.2, 0.22, 0.2, "#8e969f");
  box(0.22, 0, 0.085, 2.48, 0.085, "#cfd5dc");
  box(2.6, 0.44, 0.065, 0.065, 0.98, "#d8dde3");
  box(2.58, 0.94, 0.24, 0.065, 0.46, "#e6ebf0");
  box(2.53, 0.96, 0.2, 0.045, 0.38, illuminated("#eef6ff"));
}

/** Clean tiled concrete civic forecourt for Tokyo workplaces. */
export function tokyoCivicPlot(m: CitySolids, civicX: number, z: number, side: number): void {
  const plotZ = z + side * 4.7;
  m.ground(civicX, plotZ, 8.66, 6.55, 0.302, "#aeb5bd");
  pavingGround(m, civicX, plotZ, 8.48, 6.37, 0.305, "#d2d6dc");
  pavingGround(m, civicX, z + side * 2.15, 3.6, 1.35, 0.308, "#bfc5cc");
  m.ground(civicX, z + side * 1.62, 7.9, 0.24, 0.307, "#e2e6ea");
}

/** Clean concrete Tokyo residential plot with compact gravel/zen planter court on empty lots. */
export function tokyoResidentialPlot(
  m: CitySolids,
  xx: number,
  z: number,
  side: number,
  hasHouse: boolean,
  index: number,
): void {
  const plotZ = z + side * 4.65;
  m.ground(xx, plotZ, 4.75, 6.58, 0.301, "#aeb5bd");
  pavingGround(m, xx, plotZ, 4.61, 6.44, 0.303, "#d2d6dc");
  if (hasHouse) {
    pavingGround(m, xx, z + side * 2.18, 4.28, 1.48, 0.306, "#c2c7ce");
    const backZ = z + side * 6.15;
    m.ground(xx, backZ, 3.88, 1.68, 0.305, "#a7aeb6");
    m.ground(xx, backZ, 3.64, 1.44, 0.308, "#7b986a");
    return;
  }
  pavingGround(m, xx, plotZ, 4.28, 6.08, 0.305, "#c5cbd2");
  const gardenZ = z + side * 4.55;
  m.ground(xx, gardenZ, 2.86, 2.86, 0.308, "#9ba2aa");
  m.ground(xx, gardenZ, 2.62, 2.62, 0.311, "#dfe2e5");
  m.oval(xx, 0.314, gardenZ, 0.72, 0.54, "#6f9262");
  if (index % 2 === 0) {
    m.box(xx + 0.3, 0.316, gardenZ - 0.15, 0.32, 0.26, 0.28, "#7f868e");
  }
}
