// The line a carriageway is drawn along: its mapped points with each bend rounded into a curve, so its kerbs, sidewalks
// and paint run smoothly round it. A point another carriageway shares (a junction) and a bridge stay as mapped, so
// junction arms, decks and parapets keep their places. Ground, kerb faces and paint all read this one line.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { MapWay } from "../layout/city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "../layout/city-map-format.ts";

const CARRIAGE_KINDS = new Set<MapWay["kind"]>(["main", "busway", "street", "service", "pedestrian"]);
// The longest stretch of each side of a bend its arc takes, the share of a piece two arcs may take from it, the
// smallest turn worth rounding and the turn each arc piece takes (radians).
const MAX_TANGENT = 4, SHARE = 0.45, MIN_TURN = 0.04, ARC_STEP = 0.12;

/** Whether a way is a carriageway the ground draws with kerbs (not a tunnel). */
export const isCarriageway = (way: MapWay): boolean => !(way.flags & WAY_TUNNEL) && way.points.length > 1 && CARRIAGE_KINDS.has(way.kind);

/** A point's key, to a tenth of a unit. */
export const pointKey = ([x, z]: Point2): number => (Math.round(x * 10) + 131072) * 262144 + (Math.round(z * 10) + 131072);
const sharedCache = new WeakMap<readonly MapWay[], Map<number, number>>();
const drawnCache = new WeakMap<MapWay, readonly Point2[]>();

// How many carriageways touch each point.
function sharedPoints(ways: readonly MapWay[]): Map<number, number> {
  let counts = sharedCache.get(ways);
  if (counts) return counts;
  counts = new Map();
  for (const way of ways) {
    if (!isCarriageway(way)) continue;
    for (const key of new Set(way.points.map(pointKey))) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  sharedCache.set(ways, counts);
  return counts;
}

/** A line without repeated points. */
export const deduped = (points: readonly Point2[]): Point2[] =>
  points.filter((p, i) => i === 0 || p[0] !== points[i - 1]![0] || p[1] !== points[i - 1]![1]);

/** The points of a quadratic Bezier from `start` past corner `p` to `end`, for t from t0 to t1 in `steps` pieces. */
export function bend(start: Point2, p: Point2, end: Point2, t0: number, t1: number, steps: number): Point2[] {
  return Array.from({ length: steps + 1 }, (_, k): Point2 => {
    const t = t0 + ((t1 - t0) * k) / steps, s = 1 - t;
    return [s * s * start[0] + 2 * s * t * p[0] + t * t * end[0], s * s * start[1] + 2 * s * t * p[1] + t * t * end[1]];
  });
}

/** The arc rounding the bend at p between pieces from a and to b: its two tangent points and pieces, or null where the
 *  bend is too slight to round or turns back on itself. */
export function bendArc(a: Point2, p: Point2, b: Point2): { start: Point2; end: Point2; steps: number } | null {
  const ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1], lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
  if (lu < 1e-6 || lv < 1e-6) return null;
  const turn = Math.acos(Math.max(-1, Math.min(1, (ux * vx + uz * vz) / (lu * lv))));
  if (turn < MIN_TURN || turn > Math.PI - 0.3) return null;
  // As far along each piece as the bend may take; a quadratic Bezier through the corner is tangent to both.
  const tangent = Math.min(MAX_TANGENT, lu * SHARE, lv * SHARE);
  return { start: [p[0] - (ux / lu) * tangent, p[1] - (uz / lu) * tangent], end: [p[0] + (vx / lv) * tangent, p[1] + (vz / lv) * tangent],
    steps: Math.max(2, Math.ceil(turn / ARC_STEP)) };
}

/** A line with each inner bend rounded, but at the points `fixed` keeps. */
export function roundBends(points: readonly Point2[], fixed: (p: Point2) => boolean): Point2[] {
  if (points.length < 3) return [...points];
  const out: Point2[] = [points[0]!];
  for (let i = 1; i + 1 < points.length; i++) {
    const p = points[i]!, arc = fixed(p) ? null : bendArc(points[i - 1]!, p, points[i + 1]!);
    out.push(...(arc ? bend(arc.start, p, arc.end, 0, 1, arc.steps) : [p]));
  }
  out.push(points.at(-1)!);
  return out;
}

/** The points a way of `ways` is drawn along. */
export function drawnPoints(ways: readonly MapWay[], way: MapWay): readonly Point2[] {
  const cached = drawnCache.get(way);
  if (cached) return cached;
  const points = deduped(way.points), shared = sharedPoints(ways);
  const out = isCarriageway(way) && !(way.flags & WAY_BRIDGE) ? roundBends(points, (p) => (shared.get(pointKey(p)) ?? 0) > 1) : points;
  drawnCache.set(way, out);
  return out;
}
