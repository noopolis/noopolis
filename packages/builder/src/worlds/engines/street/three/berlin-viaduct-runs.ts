// The Stadtbahn's outer edges cut into stretches: brick between the streets, one open bridge over each street. A
// bridge belongs to all tracks that cross it, so its ends are worked out once over every one of them.
import type { CityMap } from "../layout/city-map-data.ts";
import { BERLIN_RAIL_BRIDGES, type RailBridge } from "../layout/berlin-rail-bridges.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { lerp2 } from "./city-detail-parts.ts";

/** A point of a deck's edge: its place, the deck's top there and the way outward. */
export interface EdgePoint { at: Point2; top: number; out: Point2 }
/** One stretch of an edge: brick, or the bridge it crosses. */
export interface EdgeRun { points: EdgePoint[]; bridge?: BridgeSite }
type End = readonly [Point2, Point2];
export interface BridgeSite {
  bridge: RailBridge;
  /** The two abutment lines, each cut to the outer edges of the tracks that cross it. */
  ends: readonly [End, End];
  /** The ground between the abutment lines, a little wider than the tracks. */
  ring: readonly Point2[];
  box: readonly [number, number, number, number];
  /** The first rail across: its tile draws what the tracks share. */
  owner: number;
}

// How far the abutment lines reach past the mapped bridge, for a deck that is drawn wider than the real one.
const REACH = 2.5, STEP = 2.5;

function stretch([a, b]: End, by: number): End {
  const t = by / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  return [lerp2(a, b, -t), lerp2(a, b, 1 + t)];
}

/** Where segment a-b meets segment c-d, as fractions of both. */
export function crossing(a: Point2, b: Point2, c: Point2, d: Point2): readonly [number, number] | undefined {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], cross = rx * sz - rz * sx;
  if (Math.abs(cross) < 1e-9) return undefined;
  const qx = c[0] - a[0], qz = c[1] - a[1], t = (qx * sz - qz * sx) / cross, u = (qx * rz - qz * rx) / cross;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : undefined;
}

const sites = new WeakMap<CityMap, readonly BridgeSite[]>();

/** The bridges the elevated railway crosses on this map, their decks `half` wide to each side of a track. */
export function berlinBridgeSites(map: CityMap, half: number): readonly BridgeSite[] {
  let list = sites.get(map);
  if (!list) sites.set(map, (list = BERLIN_RAIL_BRIDGES.flatMap((bridge) => siteOf(map, bridge, half) ?? [])));
  return list;
}

function siteOf(map: CityMap, bridge: RailBridge, half: number): BridgeSite | undefined {
  const [al, ar, br, bl] = bridge.ring, wide = [stretch([al, ar], REACH), stretch([bl, br], REACH)] as const;
  const ring = [wide[0][0], wide[0][1], wide[1][1], wide[1][0]], xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] as const;
  const elev = cityRailElevation(map), reach = [[1, 0], [1, 0]];
  let owner = -1;
  map.rails.forEach((rail, index) => {
    if (rail.kind === "metro" || !elev.isElevatedRail(index) || !rail.points.some(([x, z], i) => {
      const [px, pz] = rail.points[i + 1] ?? [x, z];
      return Math.max(x, px) >= box[0] && Math.min(x, px) <= box[1] && Math.max(z, pz) >= box[2] && Math.min(z, pz) <= box[3];
    })) return;
    for (const edge of ribbonEdges(rail.points, half)) wide.forEach((line, e) => {
      for (let i = 0; i + 1 < edge.length; i++) {
        const hit = crossing(edge[i]!, edge[i + 1]!, line[0], line[1]);
        if (!hit) continue;
        reach[e] = [Math.min(reach[e]![0]!, hit[1]), Math.max(reach[e]![1]!, hit[1])];
        if (owner < 0) owner = index;
      }
    });
  });
  if (owner < 0 || reach.some(([lo, hi]) => lo! >= hi!)) return undefined;
  const cut = (e: 0 | 1): End => [lerp2(wide[e][0], wide[e][1], reach[e]![0]!), lerp2(wide[e][0], wide[e][1], reach[e]![1]!)];
  return { bridge, ends: [cut(0), cut(1)], ring, box, owner };
}

/** Cuts one line at every abutment and gathers its open stretches; `open` says where nothing stands beside it. */
export function edgeRuns(line: readonly Point2[], tops: readonly number[], side: 1 | -1, bridges: readonly BridgeSite[],
  open: (at: Point2, out: Point2, top: number) => boolean): EdgeRun[] {
  const runs: EdgeRun[] = [];
  let run: EdgeRun | undefined;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-4) continue;
    const out: Point2 = [-(b[1] - a[1]) / length * side, (b[0] - a[0]) / length * side];
    const near = bridges.filter(({ box }) => Math.max(a[0], b[0]) >= box[0] && Math.min(a[0], b[0]) <= box[1] &&
      Math.max(a[1], b[1]) >= box[2] && Math.min(a[1], b[1]) <= box[3]);
    const steps = Math.ceil(length / STEP), cuts = Array.from({ length: steps + 1 }, (_, k) => k / steps);
    for (const { ring } of near) for (const [c, d] of [[ring[0]!, ring[1]!], [ring[3]!, ring[2]!]] as const) {
      const hit = crossing(a, b, c, d);
      if (hit) cuts.push(hit[0]);
    }
    cuts.sort((p, q) => p - q);
    const point = (t: number): EdgePoint => ({ at: lerp2(a, b, t), top: tops[i]! + (tops[i + 1]! - tops[i]!) * t, out });
    for (let k = 0; k + 1 < cuts.length; k++) {
      if (cuts[k + 1]! - cuts[k]! < 1e-5) continue;
      const { at: mid, top } = point((cuts[k]! + cuts[k + 1]!) / 2);
      if (!open(mid, out, top)) { run = undefined; continue; }
      const bridge = near.find(({ ring }) => pointInRing(mid, ring as Point2[]));
      if (!run || run.bridge !== bridge) runs.push((run = { points: [point(cuts[k]!)], ...(bridge && { bridge }) }));
      run.points.push(point(cuts[k + 1]!));
    }
  }
  return runs;
}

/** Walks a run by length: its whole length, and the point at `s` moved outward by `off`. */
export function alongRun({ points }: EdgeRun): { length: number; at(s: number, off?: number): Point2; top(s: number): number; out(s: number): Point2 } {
  const sums = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!.at, points[i]!.at];
    sums.push(sums[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const find = (s: number): [number, number] => {
    let i = 1;
    while (i < points.length - 1 && sums[i]! < s) i++;
    return [i, Math.max(0, Math.min(1, (s - sums[i - 1]!) / (sums[i]! - sums[i - 1]! || 1)))];
  };
  return {
    length: sums.at(-1)!,
    at(s, off = 0) {
      const [i, t] = find(s), [x, z] = lerp2(points[i - 1]!.at, points[i]!.at, t), [nx, nz] = points[i]!.out;
      return [x + nx * off, z + nz * off];
    },
    top(s) { const [i, t] = find(s); return points[i - 1]!.top + (points[i]!.top - points[i - 1]!.top) * t; },
    out(s) { return points[find(s)[0]]!.out; },
  };
}
