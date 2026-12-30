// Extracts the ridden cycle network of a baked real-city map: OSM cycleways (highway=cycleway), roads with
// mapped cycle lanes or tracks (cycleway=lane|track) and quiet residential streets ridden in mixed traffic,
// each link with the lateral offset riders keep from its centre line. Segments that would put riders on a
// tram bed are dropped unless they cross it. Pure geometry (no DOM, no three.js).
import { CITY_UNIT } from "@noopolis/model";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { WAY_AREA, WAY_BRIDGE, WAY_CYCLE_LANE, WAY_ONEWAY, WAY_TUNNEL } from "./city-map-format.ts";
import { lineIndex } from "./city-map-plane.ts";
import { simplifiedWays } from "./city-map-simplify.ts";
import { CYCLE_LANE_WIDTH, TRAM_BED_HALF, wayHalfWidth } from "./city-map-way-width.ts";
import type { Point2 } from "./street-path-types.ts";

/** What a cycle link runs on: a cycleway, a painted or kerbed lane of a road, or a street shared with cars. */
export type CycleLinkKind = "cycleway" | "lane" | "street";
export const CYCLE_LINK_KINDS: readonly CycleLinkKind[] = ["cycleway", "lane", "street"];

export interface CycleLink {
  readonly from: number; readonly to: number; readonly kind: CycleLinkKind;
  /** Distance riders keep to the right of the centre line (to the left where traffic keeps left), in scene units. */
  readonly offset: number;
  readonly bridge: boolean;
}

export interface CycleNetwork {
  readonly nodes: readonly Point2[];
  readonly links: readonly CycleLink[];
}

const key = (p: Point2): string => Math.round(p[0] * 100).toString(36) + "." + Math.round(p[1] * 100).toString(36);

/** The kind of cycle link a way carries, or undefined when riders may not use it. */
export function cycleWayKind(way: MapWay): CycleLinkKind | undefined {
  if (way.flags & (WAY_TUNNEL | WAY_AREA)) return undefined;
  if (way.kind === "cycleway") return "cycleway";
  if ((way.kind === "main" || way.kind === "street" || way.kind === "busway") && (way.flags & WAY_CYCLE_LANE)) return "lane";
  if (way.kind === "street") return "street";
  return undefined;
}

/** Where riders keep across a way: mid right half of a cycleway, the middle of a cycle lane, or near the kerb of a shared street. */
export function cycleOffset(way: MapWay, kind: CycleLinkKind): number {
  const half = wayHalfWidth(way);
  if (kind === "cycleway") return way.flags & WAY_ONEWAY ? 0 : half / 2;
  if (kind === "lane") return Math.max(0, half - CYCLE_LANE_WIDTH / 2);
  return Math.max(0, half - 0.45);
}

/** Half a rider's width (0.3 m): a rider whose line keeps this far outside a tram bed rides clear of it. */
const RIDER_HALF = 0.3 / CITY_UNIT;

/** Whether a ridden stretch a-b (already offset) runs along a tram bed: more of it lies on the bed than any crossing would. */
function alongTram(tram: ReturnType<typeof lineIndex>, a: Point2, b: Point2): boolean {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const steps = Math.max(1, Math.ceil(length / 0.25));
  let inside = 0;
  for (let i = 0; i <= steps; i++) {
    if (tram.near([a[0] + (b[0] - a[0]) * (i / steps), a[1] + (b[1] - a[1]) * (i / steps)], TRAM_BED_HALF + RIDER_HALF)) inside++;
  }
  return inside * (length / steps) > 2.5 * TRAM_BED_HALF;
}

/** Strongly connected components large enough to serve a whole bank or district separated by water. */
function majorCycleComponents(links: readonly { from: number; to: number }[], count: number): Set<number> {
  const fwd: number[][] = Array.from({ length: count }, () => []);
  const rev: number[][] = Array.from({ length: count }, () => []);
  for (const l of links) { fwd[l.from]!.push(l.to); rev[l.to]!.push(l.from); }
  const seen = new Uint8Array(count), order: number[] = [];
  for (let i = 0; i < count; i++) {
    if (seen[i]) continue;
    const stack: [number, number][] = [[i, 0]];
    seen[i] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      const next = fwd[top[0]]!;
      if (top[1] < next.length) {
        const nb = next[top[1]++]!;
        if (!seen[nb]) { seen[nb] = 1; stack.push([nb, 0]); }
      } else { order.push(top[0]); stack.pop(); }
    }
  }
  const seen2 = new Uint8Array(count), comps: number[][] = [];
  for (let k = order.length - 1; k >= 0; k--) {
    const start = order[k]!;
    if (seen2[start]) continue;
    const comp: number[] = [], stack = [start];
    seen2[start] = 1;
    while (stack.length) {
      const u = stack.pop()!;
      comp.push(u);
      for (const v of rev[u]!) if (!seen2[v]) { seen2[v] = 1; stack.push(v); }
    }
    comps.push(comp);
  }
  const largest = comps.reduce((best, comp) => Math.max(best, comp.length), 0);
  const floor = Math.max(40, Math.floor(largest * 0.25));
  const keep = new Set<number>();
  for (const comp of comps) if (comp.length >= floor || comp.length === largest) for (const node of comp) keep.add(node);
  return keep;
}

/**
 * The major strongly connected cycle components of `map`, riding on the `driveSide` of each way, and both ways
 * along one-way residential streets when the city lets riders ride `contraflow`.
 */
export function buildCycleNetwork(map: CityMap, driveSide: "left" | "right", contraflow = false): CycleNetwork | undefined {
  const ways = simplifiedWays(map, 0.22);
  const tram = lineIndex(map.rails.filter((rail) => rail.kind === "tram").map((rail) => rail.points));
  const side = driveSide === "left" ? -1 : 1;
  const ids = new Map<string, number>(), points: Point2[] = [];
  const idOf = (p: Point2): number => {
    const k = key(p);
    let id = ids.get(k);
    if (id === undefined) { ids.set(k, (id = points.length)); points.push([p[0], p[1]]); }
    return id;
  };
  const raw: CycleLink[] = [];
  const seen = new Set<string>();
  const ride = (way: MapWay, kind: CycleLinkKind, a: Point2, b: Point2): void => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-3) return;
    const offset = cycleOffset(way, kind) * side;
    // The right of travel direction a->b in the x/z plane (x right, z towards the viewer).
    const nx = -(b[1] - a[1]) / length * offset, nz = (b[0] - a[0]) / length * offset;
    if (alongTram(tram, [a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz])) return;
    const from = idOf(a), to = idOf(b), k = `${from}>${to}`;
    if (from === to || seen.has(k)) return;
    seen.add(k);
    raw.push({ from, to, kind, offset: Math.round(offset * 1000) / 1000, bridge: !!(way.flags & WAY_BRIDGE) });
  };
  for (const way of ways) {
    const kind = cycleWayKind(way);
    if (!kind) continue;
    const oneway = !!(way.flags & WAY_ONEWAY) && !(contraflow && way.kind === "street");
    for (let i = 0; i + 1 < way.points.length; i++) {
      const a = way.points[i]!, b = way.points[i + 1]!;
      ride(way, kind, a, b);
      if (!oneway) ride(way, kind, b, a);
    }
  }
  const strong = majorCycleComponents(raw, points.length);
  if (strong.size < 2) return undefined;
  // Renumber the kept nodes densely.
  const kept = new Map<number, number>(), nodes: Point2[] = [];
  for (let i = 0; i < points.length; i++) if (strong.has(i)) { kept.set(i, nodes.length); nodes.push(points[i]!); }
  const links = raw.filter((link) => strong.has(link.from) && strong.has(link.to))
    .map((link) => ({ ...link, from: kept.get(link.from)!, to: kept.get(link.to)! }));
  return { nodes, links };
}
