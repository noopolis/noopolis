// A city's signature night light (city.json `night.windows`): the footprint edges of buildings of the named uses that
// front one of the named streets or stretches. The view's backdrop lights their ground floors after dusk in the skin's
// colour (Amsterdam: the red-light windows of De Wallen and the Singel).
import type { CityStretch } from "@noopolis/model";
import { finishSteps, type WorkSteps } from "../../../contract/steps.ts";
import type { CityMap, MapBuilding, MapWay } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import type { Point2 } from "./street-path-types.ts";

// How far a facade may stand from a street's centre line to front it, in units.
export const FRONT_REACH = 2.5;

export type Segment = readonly [Point2, Point2];

const segmentsOf = (ways: readonly MapWay[]): Segment[] =>
  ways.flatMap((way) => way.points.slice(1).map((point, i): Segment => [way.points[i]!, point]));

/** The closest point of a segment to p. */
export function closestOnSegment(p: Point2, [a, b]: Segment): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = dx * dx + dz * dz;
  const t = length > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length)) : 0;
  return [a[0] + dx * t, a[1] + dz * t];
}

const gap = (p: Point2, q: Point2): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
const middle = ([a, b]: Segment): Point2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// The point of `from` closest to any point of `to`.
function meeting(from: readonly Segment[], to: readonly Segment[]): Point2 | undefined {
  let best: Point2 | undefined, distance = Infinity;
  for (const s of from)
    for (const t of to)
      for (const p of t) {
        const c = closestOnSegment(p, s), d = gap(c, p);
        if (d < distance) [best, distance] = [c, d];
      }
  return best;
}

/** Every street name a city's night windows front, whole or in stretches. */
export const nightWindowStreets = (map: CityMap): string[] =>
  cityById(map.city).definition.night.windows.flatMap((group) => [...group.streets, ...(group.stretches ?? []).map((stretch) => stretch.street)]);

// The centre-line segments of one stretch: north (-z) of where its cross streets meet it, or between two cross
// streets on the side they meet it.
function stretchSegments(named: (...names: readonly string[]) => Segment[], stretch: CityStretch): Segment[] {
  const street = named(stretch.street);
  if ("northOf" in stretch) {
    const cut = meeting(named(...stretch.northOf), street);
    return cut ? street.filter((s) => middle(s)[1] < cut[1]) : [];
  }
  const a = meeting(named(stretch.between[0]), street), b = meeting(named(stretch.between[1]), street);
  if (!a || !b) return [];
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
  return street.filter((s) => {
    const m = middle(s), t = ((m[0] - a[0]) * dx + (m[1] - a[1]) * dz) / (length * length);
    return t >= -0.05 && t <= 1.05 && Math.abs((m[0] - a[0]) * dz - (m[1] - a[1]) * dx) / length < stretch.side;
  });
}

/** The centre-line segments of every street one group of night windows fronts. */
export function nightWindowSegments(map: CityMap, group = 0): Segment[] {
  const windows = cityById(map.city).definition.night.windows[group];
  if (!windows) return [];
  const named = (...names: readonly string[]): Segment[] => segmentsOf(map.ways.filter((way) => way.name && names.includes(way.name)));
  return [...named(...windows.streets), ...(windows.stretches ?? []).flatMap((stretch) => stretchSegments(named, stretch))];
}

/** Whether the edge a→b of a counter-clockwise outline faces one of the segments within `reach` (default FRONT_REACH). */
export function frontsSegment(a: Point2, b: Point2, segments: readonly Segment[], reach = FRONT_REACH): boolean {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  if (length < 0.5) return false;
  const m: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nx = dz / length, nz = -dx / length;
  return segments.some((segment) => {
    const c = closestOnSegment(m, segment), d = gap(c, m);
    return d <= reach && (d < 0.05 || ((c[0] - m[0]) * nx + (c[1] - m[1]) * nz) / d > 0.5);
  });
}

/** Building index to the outline edges (index i is the edge from point i to i + 1) that front a night-window street. */
export function nightWindowFronts(map: CityMap): Map<number, Set<number>> {
  return finishSteps(nightWindowFrontsInSteps(map));
}

// The same, pausing every few thousand buildings.
export function* nightWindowFrontsInSteps(map: CityMap): WorkSteps<Map<number, Set<number>>> {
  const fronts = new Map<number, Set<number>>(), groups = cityById(map.city).definition.night.windows;
  for (let group = 0; group < groups.length; group++) yield* frontsOf(map, nightWindowSegments(map, group), new Set(groups[group]!.uses), fronts);
  return fronts;
}

// Spatial grid cell edge for segment lookup (units).
const SEG_CELL = 16;
const segKey = (cx: number, cz: number): number => (cx + 4096) * 8192 + cz + 4096;

// The edges of buildings of `uses` that front `segments`, added to `fronts`.
function* frontsOf(map: CityMap, segments: readonly Segment[], uses: ReadonlySet<string>, fronts: Map<number, Set<number>>): WorkSteps<void> {
  if (!segments.length) return;
  // Wide multi-lane Tokyo boulevards (Chuo-dori, Harumi-dori) set building fronts further from road centrelines.
  const frontReach = map.city === "tokyo" ? 6.8 : FRONT_REACH;
  const reach = frontReach + 1;
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  const grid = new Map<number, Segment[]>();
  for (let si = 0; si < segments.length; si++) {
    const s = segments[si]!;
    const [p, q] = s;
    const sl = Math.min(p[0], q[0]), sr = Math.max(p[0], q[0]), sn = Math.min(p[1], q[1]), sf = Math.max(p[1], q[1]);
    [l, r, n, f] = [Math.min(l, sl), Math.max(r, sr), Math.min(n, sn), Math.max(f, sf)];
    for (let cx = Math.floor(sl / SEG_CELL); cx <= Math.floor(sr / SEG_CELL); cx++)
      for (let cz = Math.floor(sn / SEG_CELL); cz <= Math.floor(sf / SEG_CELL); cz++) {
        const key = segKey(cx, cz), list = grid.get(key);
        if (list) list.push(s);
        else grid.set(key, [s]);
      }
    if (si % 400 === 399) yield;
  }
  const near = (b: MapBuilding): boolean => b.box[0] <= r + reach && b.box[1] >= l - reach && b.box[2] <= f + reach && b.box[3] >= n - reach;
  yield;
  for (const [index, building] of map.buildings.entries()) {
    if (index % 400 === 399) yield;
    if (!uses.has(building.use) || building.outline || building.hidden || !near(building)) continue;
    const ring = building.rings[0] ?? [];
    const [bl, br, bn, bf] = building.box;
    const close: Segment[] = [];
    for (let cx = Math.floor((bl - reach) / SEG_CELL); cx <= Math.floor((br + reach) / SEG_CELL); cx++)
      for (let cz = Math.floor((bn - reach) / SEG_CELL); cz <= Math.floor((bf + reach) / SEG_CELL); cz++) {
        const list = grid.get(segKey(cx, cz));
        if (!list) continue;
        for (const s of list) {
          const [p, q] = s;
          if (Math.min(p[0], q[0]) <= br + reach && Math.max(p[0], q[0]) >= bl - reach
            && Math.min(p[1], q[1]) <= bf + reach && Math.max(p[1], q[1]) >= bn - reach) close.push(s);
        }
      }
    if (!close.length) continue;
    for (let i = 0; i < ring.length; i++)
      if (frontsSegment(ring[i]!, ring[(i + 1) % ring.length]!, close, frontReach)) {
        const edges = fronts.get(building.index) ?? new Set<number>();
        fronts.set(building.index, edges.add(i));
      }
  }
}
