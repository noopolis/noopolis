// The line a tram track is drawn along: its mapped points with each bend rounded (city-way-drawn.ts), where two
// tracks meet end to end each drawing half of the curve between them, and where a track branches off another at a
// switch, its first stretch curving out of the through track's heading. Its bed, rails and overhead line read it, and
// the trams that ride it (city-tram-track.ts).
import type { Point2 } from "./street-path-types.ts";
import type { MapRail } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "./city-map-format.ts";
import { bend, bendArc, deduped, pointKey, roundBends } from "./city-way-drawn.ts";

// How far along its branch a switch's curve runs, at most, and the share of the branch's first piece it may take.
const SWITCH_LENGTH = 6, SWITCH_SHARE = 0.5;
// How far from straight on two pieces may lean and still run through a switch (cosine), and how far a branch may
// lean off the through track's heading and still leave it at the switch (cosine).
const THROUGH = Math.cos(0.17), BRANCH = Math.cos(Math.PI / 4);

/** Whether a rail is a tram track drawn on the street (not a tunnel). */
export const isTramTrack = (rail: MapRail): boolean => rail.kind === "tram" && !(rail.flags & WAY_TUNNEL) && rail.points.length > 1;

// The pieces of tram track leaving each point: their tracks, the neighbour each heads to and whether it is an end.
interface Piece { rail: MapRail; to: Point2; end: boolean }
const piecesCache = new WeakMap<readonly MapRail[], Map<number, Piece[]>>();
const drawnCache = new WeakMap<MapRail, readonly Point2[]>();

function piecesAt(rails: readonly MapRail[]): Map<number, Piece[]> {
  let pieces = piecesCache.get(rails);
  if (pieces) return pieces;
  pieces = new Map();
  for (const rail of rails) {
    if (!isTramTrack(rail)) continue;
    const points = deduped(rail.points);
    points.forEach((p, i) => {
      const list = pieces!.get(pointKey(p)) ?? [];
      for (const j of [i - 1, i + 1]) if (points[j]) list.push({ rail, to: points[j]!, end: i === 0 || i === points.length - 1 });
      pieces!.set(pointKey(p), list);
    });
  }
  piecesCache.set(rails, pieces);
  return pieces;
}

const unit = (from: Point2, to: Point2): Point2 => {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  return [(to[0] - from[0]) / l, (to[1] - from[1]) / l];
};
const dot = (a: Point2, b: Point2): number => a[0] * b[0] + a[1] * b[1];

// The track's end `p`, its mapped neighbour `next`, as it meets the others there: half the curve into the one track
// it meets end to end, a switch's curve out of the track it branches off, or as mapped. Both stay within the half of
// the piece next to p that a bend at `next` leaves free.
function startOf(rail: MapRail, p: Point2, next: Point2, pieces: readonly Piece[]): Point2[] {
  const others = pieces.filter((piece) => piece.rail !== rail);
  if (others.length === 1 && others[0]!.end && !(others[0]!.rail.flags & WAY_BRIDGE)) {
    // The other track's half of this curve runs from its tangent point to the middle; this one from the middle on.
    const arc = bendArc(others[0]!.to, p, next);
    return arc ? bend(arc.start, p, arc.end, 0.5, 1, Math.max(1, Math.ceil(arc.steps / 2))) : [p];
  }
  const out = unit(p, next), through = others.map((piece) => unit(p, piece.to))
    .filter((d, i, all) => dot(d, out) > BRANCH && all.some((e, j) => j !== i && dot(d, e) < -THROUGH));
  if (!through.length || others.length < 2) return [p];
  const along = through.reduce((best, d) => (dot(d, out) > dot(best, out) ? d : best));
  if (dot(along, out) > Math.cos(0.04)) return [p];
  // A cubic from the switch, leaving along the through track, to a point on the branch, arriving along it.
  const length = Math.min(SWITCH_LENGTH, SWITCH_SHARE * Math.hypot(next[0] - p[0], next[1] - p[1])), reach = length / 2;
  const q: Point2 = [p[0] + out[0] * length, p[1] + out[1] * length], c1: Point2 = [p[0] + along[0] * reach, p[1] + along[1] * reach];
  const c2: Point2 = [q[0] - out[0] * reach, q[1] - out[1] * reach], steps = Math.max(2, Math.ceil(Math.acos(dot(along, out)) / 0.06));
  return Array.from({ length: steps + 1 }, (_, k): Point2 => {
    const t = k / steps, s = 1 - t, [w0, w1, w2, w3] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    return [w0 * p[0] + w1 * c1[0] + w2 * c2[0] + w3 * q[0], w0 * p[1] + w1 * c1[1] + w2 * c2[1] + w3 * q[1]];
  });
}

/** The points a tram track of `rails` is drawn along; other rails as mapped. */
export function drawnRailPoints(rails: readonly MapRail[], rail: MapRail): readonly Point2[] {
  const cached = drawnCache.get(rail);
  if (cached) return cached;
  let out = deduped(rail.points);
  if (isTramTrack(rail) && !(rail.flags & WAY_BRIDGE) && out.length > 1) {
    const pieces = piecesAt(rails), at = (p: Point2): Piece[] => pieces.get(pointKey(p)) ?? [];
    const rounded = roundBends(out, (p) => new Set(at(p).map((piece) => piece.rail)).size > 1);
    const [first, second] = [out[0]!, out[1]!], [last, before] = [out.at(-1)!, out.at(-2)!];
    out = [...startOf(rail, first, second, at(first)), ...rounded.slice(1, -1), ...startOf(rail, last, before, at(last)).reverse()];
  }
  drawnCache.set(rail, out);
  return out;
}
