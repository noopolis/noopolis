// Recorded-vehicle lane-offset lookup and tangent-arc trail smoothing built on `street-road-curves.ts`.
import { ROAD_Y } from "./city-map-levels.ts";
import { buildSmoothedLaneCurve, sampleSmoothedLaneCurve, type SmoothedLaneCurve } from "./street-road-curves.ts";

const trailCurveCache = new WeakMap<readonly (readonly number[])[], SmoothedLaneCurve | null>();

/** Fast spatial lookup of unsigned per-link lane offset from packed session road metadata. */
export function buildLaneOffsetLookup(
  road: { readonly nodes: string; readonly links: string; readonly offsets?: string | undefined } | undefined,
): ((x: number, z: number, heading: number, fallbackScale: number) => number) | undefined {
  if (!road?.nodes || !road.links || !road.offsets) return undefined;
  const nodes = road.nodes.split(",").map(Number);
  const links = road.links.split(",").map(Number);
  const offsets = road.offsets.split(",").map(Number);
  const nCount = Math.floor(nodes.length / 2), eCount = Math.floor(links.length / 2);
  if (nCount < 2 || eCount < 1) return undefined;
  const CELL = 16;
  const key = (cx: number, cz: number): number => (cx + 4096) * 8192 + (cz + 4096);
  const grid = new Map<number, number[]>();
  const segs = new Float32Array(eCount * 6);
  let valid = 0;
  for (let e = 0; e < eCount; e++) {
    const f = links[e * 2]!, t = links[e * 2 + 1]!, off = offsets[e];
    if (f < 0 || f >= nCount || t < 0 || t >= nCount || off === undefined || !Number.isFinite(off)) continue;
    const ax = nodes[f * 2]!, az = nodes[f * 2 + 1]!, bx = nodes[t * 2]!, bz = nodes[t * 2 + 1]!;
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const o = valid * 6;
    segs[o] = ax; segs[o + 1] = az; segs[o + 2] = dx / len; segs[o + 3] = dz / len;
    segs[o + 4] = len; segs[o + 5] = off;
    for (let cx = Math.floor(Math.min(ax, bx) / CELL), x1 = Math.floor(Math.max(ax, bx) / CELL); cx <= x1; cx++) {
      for (let cz = Math.floor(Math.min(az, bz) / CELL), z1 = Math.floor(Math.max(az, bz) / CELL); cz <= z1; cz++) {
        const k = key(cx, cz);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(valid);
      }
    }
    valid++;
  }
  return (x, z, heading, fallbackScale) => {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const hx = Math.cos(heading), hz = Math.sin(heading);
    let bestScore = Infinity, bestOff = 0.56 * fallbackScale;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(key(cx + dx, cz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const o = list[i]! * 6;
          const ax = segs[o]!, az = segs[o + 1]!, ux = segs[o + 2]!, uz = segs[o + 3]!, len = segs[o + 4]!;
          const proj = Math.max(0, Math.min(len, (x - ax) * ux + (z - az) * uz));
          const dist = Math.hypot(x - (ax + ux * proj), z - (az + uz * proj));
          if (dist > 3.5) continue;
          const score = dist + (ux * hx + uz * hz > 0.5 ? 0 : 1.5);
          if (score < bestScore) { bestScore = score; bestOff = segs[o + 5]!; }
        }
      }
    }
    return bestOff;
  };
}

/**
 * Smooths a recorded multi-point road vehicle trail (`[x, y, z, heading][]`) around interior corners
 * so recorded Simfile vehicles steer along tangent arcs without crabbing on straight segments.
 */
export function sampleSmoothedTrail(
  trail: readonly (readonly number[])[],
  times: readonly number[],
  time: number,
  radiusU = 1.6,
): [number, number, number, number] {
  const n = trail.length;
  if (n === 1) {
    const p = trail[0]!;
    return [p[0] ?? 0, p[1] ?? ROAD_Y, p[2] ?? 0, p[3] ?? 0];
  }
  if (time <= (times[0] ?? 0)) {
    const a = trail[0]!, b = trail[1]!;
    const h = Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[2] ?? 0) - (a[2] ?? 0)) > 1e-4
      ? Math.atan2((b[2] ?? 0) - (a[2] ?? 0), (b[0] ?? 0) - (a[0] ?? 0))
      : (a[3] ?? 0);
    return [a[0] ?? 0, a[1] ?? ROAD_Y, a[2] ?? 0, h];
  }
  if (time >= (times[n - 1] ?? 1)) {
    const a = trail[n - 2]!, b = trail[n - 1]!;
    const h = Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[2] ?? 0) - (a[2] ?? 0)) > 1e-4
      ? Math.atan2((b[2] ?? 0) - (a[2] ?? 0), (b[0] ?? 0) - (a[0] ?? 0))
      : (b[3] ?? 0);
    return [b[0] ?? 0, b[1] ?? ROAD_Y, b[2] ?? 0, h];
  }
  let curve = trailCurveCache.get(trail);
  if (curve === undefined) {
    const coords: [number, number][] = trail.map((p) => [p[0] ?? 0, p[2] ?? 0]);
    const zeros = new Array<number>(n - 1).fill(0);
    curve = buildSmoothedLaneCurve(coords, zeros, "right", radiusU, 4.0);
    trailCurveCache.set(trail, curve);
  }
  if (!curve) {
    const a = trail[0]!, b = trail[n - 1]!;
    const u = Math.max(0, Math.min(1, (time - (times[0] ?? 0)) / Math.max(1e-6, (times[n - 1] ?? 1) - (times[0] ?? 0))));
    const h = Math.atan2((b[2] ?? 0) - (a[2] ?? 0), (b[0] ?? 0) - (a[0] ?? 0));
    return [
      (a[0] ?? 0) + ((b[0] ?? 0) - (a[0] ?? 0)) * u,
      (a[1] ?? ROAD_Y) + ((b[1] ?? ROAD_Y) - (a[1] ?? ROAD_Y)) * u,
      (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * u,
      h,
    ];
  }
  let lo = 0;
  while (lo + 1 < n - 1 && (times[lo + 1] ?? 0) <= time) lo++;
  const t0 = times[lo] ?? 0, t1 = times[lo + 1] ?? 1;
  const frac = Math.max(0, Math.min(1, (time - t0) / Math.max(1e-6, t1 - t0)));
  const d = curve.nodeDist[lo]! + (curve.nodeDist[lo + 1]! - curve.nodeDist[lo]!) * frac;
  const [x, , z, heading] = sampleSmoothedLaneCurve(curve.points, curve.cumLen, curve.headings, d);
  const y = (trail[lo]![1] ?? ROAD_Y) + ((trail[lo + 1]![1] ?? ROAD_Y) - (trail[lo]![1] ?? ROAD_Y)) * frac;
  return [x, y, z, heading];
}
