// The red-light windows of De Wallen and the Singel: the footprint edges of houses and shops that front one of the
// red-light streets. The view's backdrop lights their ground floors red after dusk.
import { finishSteps, type WorkSteps } from "../../../contract/steps.ts";
import type { AmsterdamMap, MapBuilding, MapWay } from "./amsterdam-map-data.ts";
import type { Point2 } from "./street-path-types.ts";

// Streets whose whole mapped length is red-light, then the two partial stretches.
export const RED_LIGHT_STREETS = [
  "Oudezijds Achterburgwal", "Molensteeg", "Trompettersteeg", "Stoofsteeg", "Bloedstraat", "Barndesteeg",
  "Sint Annenstraat", "Sint Annendwarsstraat", "Oudekennissteeg", "Dollebegijnensteeg", "Goldbergersteeg", "Korte Niezel",
  "Boomsloot",
] as const;
// Oudezijds Voorburgwal north of Damstraat and Oude Doelenstraat (north is -z on the map).
const VOORBURGWAL = "Oudezijds Voorburgwal", VOORBURGWAL_SOUTH = ["Damstraat", "Oude Doelenstraat"];
// The Singel between Oude Nieuwstraat and Korte Korsjespoortsteeg, on the side those streets meet.
const SINGEL = "Singel", SINGEL_ENDS = ["Oude Nieuwstraat", "Korte Korsjespoortsteeg"] as const, SINGEL_SIDE = 6;
export const RED_LIGHT_NAMES: readonly string[] = [...RED_LIGHT_STREETS, VOORBURGWAL, SINGEL];
// How far a facade may stand from a street's centre line to front it, in units.
export const FRONT_REACH = 2.5;
const RED_USES = new Set(["house", "shop"]);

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

/** The centre-line segments of every red-light street on the map. */
export function redLightSegments(map: AmsterdamMap): Segment[] {
  const named = (...names: readonly string[]): Segment[] => segmentsOf(map.ways.filter((way) => way.name && names.includes(way.name)));
  const segments = named(...RED_LIGHT_STREETS);
  const voorburgwal = named(VOORBURGWAL), cut = meeting(named(...VOORBURGWAL_SOUTH), voorburgwal);
  if (cut) segments.push(...voorburgwal.filter((s) => middle(s)[1] < cut[1]));
  const singel = named(SINGEL), a = meeting(named(SINGEL_ENDS[0]), singel), b = meeting(named(SINGEL_ENDS[1]), singel);
  if (a && b) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    segments.push(...singel.filter((s) => {
      const m = middle(s), t = ((m[0] - a[0]) * dx + (m[1] - a[1]) * dz) / (length * length);
      return t >= -0.05 && t <= 1.05 && Math.abs((m[0] - a[0]) * dz - (m[1] - a[1]) * dx) / length < SINGEL_SIDE;
    }));
  }
  return segments;
}

/** Whether the edge a→b of a counter-clockwise outline faces one of the segments within FRONT_REACH. */
export function frontsSegment(a: Point2, b: Point2, segments: readonly Segment[]): boolean {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  if (length < 0.5) return false;
  const m: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], nx = dz / length, nz = -dx / length;
  return segments.some((segment) => {
    const c = closestOnSegment(m, segment), d = gap(c, m);
    return d <= FRONT_REACH && (d < 0.05 || ((c[0] - m[0]) * nx + (c[1] - m[1]) * nz) / d > 0.5);
  });
}

/** Building index to the outline edges (index i is the edge from point i to i + 1) that front a red-light street. */
export function redLightFronts(map: AmsterdamMap): Map<number, Set<number>> {
  return finishSteps(redLightFrontsInSteps(map));
}

// The same, pausing every few thousand buildings.
export function* redLightFrontsInSteps(map: AmsterdamMap): WorkSteps<Map<number, Set<number>>> {
  const segments = redLightSegments(map), fronts = new Map<number, Set<number>>();
  if (!segments.length) return fronts;
  const reach = FRONT_REACH + 1;
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const s of segments)
    for (const [x, z] of s) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
  const near = (b: MapBuilding): boolean => b.box[0] <= r + reach && b.box[1] >= l - reach && b.box[2] <= f + reach && b.box[3] >= n - reach;
  yield;
  for (const [index, building] of map.buildings.entries()) {
    if (index % 3000 === 2999) yield;
    if (!RED_USES.has(building.use) || building.outline || building.hidden || !near(building)) continue;
    const ring = building.rings[0] ?? [];
    const [bl, br, bn, bf] = building.box;
    const close = segments.filter(([p, q]) => Math.min(p[0], q[0]) <= br + reach && Math.max(p[0], q[0]) >= bl - reach
      && Math.min(p[1], q[1]) <= bf + reach && Math.max(p[1], q[1]) >= bn - reach);
    if (!close.length) continue;
    for (let i = 0; i < ring.length; i++)
      if (frontsSegment(ring[i]!, ring[(i + 1) % ring.length]!, close)) {
        const edges = fronts.get(building.index) ?? new Set<number>();
        fronts.set(building.index, edges.add(i));
      }
  }
  return fronts;
}
