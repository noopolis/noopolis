// The streets of an Amsterdam detail tile: clinker carriageways at their mapped or usual width, asphalt main roads
// with their lines, red cycle lanes, raised brick sidewalks behind a granite kerb, and raised tiled footpaths.
// Everything sits just over the backdrop's flat way and under where walkers (WALK_Y) and vehicles ride.
import { BRIDGE_Y, WALK_Y, WAY_Y } from "../layout/amsterdam-map-levels.ts";
import {
  WAY_BRIDGE, WAY_CYCLE_LANE, WAY_ONEWAY, WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT, type WayKind,
} from "../layout/amsterdam-map-format.ts";
import type { MapWay } from "../layout/amsterdam-map-data.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { backdropWayWidth, ribbonEdges } from "./amsterdam-backdrop-lines.ts";
import { hashOf, rgb, type BackdropSink, type Rgb } from "./amsterdam-backdrop-sink.ts";
import { edgeFace, jitter, lerp2, pieces, stripPiece } from "./amsterdam-detail-parts.ts";
import type { DetailIndex, Line, TileItems } from "./amsterdam-detail-index.ts";

export interface WayProfile {
  // Half the carriageway (or path) width, in units.
  half: number;
  // The surface's height, and the height its paint lies at.
  y: number;
  paint: number;
  // Sidewalks on the left and right, and whether the map says so.
  kerbs: readonly [boolean, boolean];
  mapped: boolean;
  // A cycle lane's width on each edge (0 for none).
  cycle: number;
  lanes: number;
  oneway: boolean;
  drivable: boolean;
}

interface Look { color: Rgb; lift: number; piece: number }
const ASPHALT = rgb("#4d4947"), CLINKER = rgb("#6b5147"), SQUARE_CLINKER = rgb("#8a705f"), RED = rgb("#a2443a");
const LOOKS: Record<WayKind, Look> = {
  main: { color: ASPHALT, lift: 0, piece: 2.5 },
  busway: { color: rgb("#55504c"), lift: 1, piece: 2.5 },
  street: { color: CLINKER, lift: 2, piece: 0.7 },
  service: { color: rgb("#71584c"), lift: 3, piece: 0.7 },
  pedestrian: { color: SQUARE_CLINKER, lift: 4, piece: 0.7 },
  cycleway: { color: RED, lift: 5, piece: 2 },
  footway: { color: rgb("#97918a"), lift: 6, piece: 0.5 },
  steps: { color: rgb("#8d8780"), lift: 7, piece: 0.12 },
};
const SIDEWALK = rgb("#93654f"), SIDEWALK_EDGE = rgb("#6a4b3d"), KERB = rgb("#aaa69d"), KERB_FACE = rgb("#87837b");
const WHITE = rgb("#e6e2d6"), CYCLE_PAINT = rgb("#a64a3c"), STEP_NOSE = rgb("#6c6761");
const SIDEWALK_WIDTH = 0.72, KERB_WIDTH = 0.07, CYCLE_LANE = 0.62, LINE = 0.028;
// The carriageway sits this far over the backdrop's way, each kind a step over the last so crossings never fight.
const SURFACE = 0.006, SURFACE_STEP = 0.0003, PAINT = 0.0105;
export const SIDEWALK_Y = WALK_Y - 0.001;

const DRIVABLE = new Set<WayKind>(["main", "street", "service", "busway"]);

/** How the detail draws a way: width, height, sidewalks, cycle lanes and lanes. */
export function wayProfile(way: MapWay): WayProfile {
  const { kind, flags } = way, bridge = !!(flags & WAY_BRIDGE), oneway = !!(flags & WAY_ONEWAY), drivable = DRIVABLE.has(kind);
  const lanes = way.lanes ?? (kind === "main" ? 2 : kind === "busway" && !oneway ? 2 : 1);
  const cycle = drivable && flags & WAY_CYCLE_LANE ? CYCLE_LANE : 0;
  const usual: Record<WayKind, number> = {
    main: lanes * 1.3, busway: lanes * 1.3, street: oneway ? 1.5 : 2.1, service: 1.3, pedestrian: 2.6,
    cycleway: oneway ? 0.85 : 1.1, footway: 0.75, steps: 0.8,
  };
  let width = way.width ?? usual[kind] + 2 * cycle;
  width = Math.max(0.6, Math.min(7, width));
  if (bridge) width = Math.min(width, backdropWayWidth(kind) - 0.3);
  const sides = flags & (WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT), base = bridge ? BRIDGE_Y : WAY_Y;
  const kerbs: readonly [boolean, boolean] = !drivable || bridge ? [false, false]
    : sides ? [!!(flags & WAY_SIDEWALK_LEFT), !!(flags & WAY_SIDEWALK_RIGHT)]
    : kind === "main" || kind === "street" ? [true, true] : [false, false];
  return { half: width / 2, y: base + SURFACE + SURFACE_STEP * LOOKS[kind].lift, paint: base + PAINT, kerbs, mapped: !!sides,
    cycle: width > 2 * cycle + 0.8 ? cycle : 0, lanes, oneway, drivable };
}

// Paint along a line at an offset, solid or dashed (`dash` on, `dash` off), over the given segments.
function paintLine(sink: BackdropSink, line: Line, segments: readonly number[], offset: number, y: number, dash = 0, color = WHITE): void {
  const [left, right] = ribbonEdges(line.points, LINE, offset);
  for (const i of segments)
    if (!dash) stripPiece(sink, left, right, i, 0, 1, y, color);
    else for (const [t0, t1, k] of pieces(line.at, i, dash)) if (k % 2 === 0) stripPiece(sink, left, right, i, t0, t1, y, color);
}

// Lane lines of a main road or bus lane, and the cycle lanes along its edges.
function markings(sink: BackdropSink, way: MapWay, profile: WayProfile, line: Line, segments: readonly number[]): void {
  const { half, cycle, paint, lanes, oneway } = profile;
  if (cycle)
    for (const side of [1, -1]) {
      const [left, right] = ribbonEdges(line.points, cycle / 2, side * (half - cycle / 2));
      for (const i of segments) stripPiece(sink, left, right, i, 0, 1, paint - 0.0015, CYCLE_PAINT);
      paintLine(sink, line, segments, side * (half - cycle), paint, 0.5);
    }
  if (way.kind !== "main" && way.kind !== "busway") return;
  if (half > 1 && !cycle) for (const side of [1, -1]) paintLine(sink, line, segments, side * (half - 0.12), paint);
  const inner = half - cycle;
  if (!oneway && lanes >= 2) paintLine(sink, line, segments, 0, paint, 1.2);
  else for (let lane = 1; lane < lanes; lane++) paintLine(sink, line, segments, -inner + (2 * inner * lane) / lanes, paint, 1.2);
}

// Raised brick sidewalks behind a kerb. Sidewalks the map does not give are left out where they would stand
// over a canal's quay.
function sidewalks(sink: BackdropSink, index: DetailIndex, profile: WayProfile, line: Line, segments: readonly number[]): void {
  const { half, y } = profile;
  [1, -1].forEach((side, n) => {
    if (!profile.kerbs[n]) return;
    const [left, right] = ribbonEdges(line.points, SIDEWALK_WIDTH / 2, side * (half + SIDEWALK_WIDTH / 2));
    const [inner, outer] = side > 0 ? [right, left] : [left, right];
    const [kerbLeft, kerbRight] = ribbonEdges(line.points, KERB_WIDTH / 2, side * (half + KERB_WIDTH / 2));
    for (const i of segments) {
      const a = outer[i], b = outer[i + 1];
      if (!a || !b) continue;
      const middle = lerp2(a, b, 0.5);
      if (!profile.mapped && index.nearest(middle[0], middle[1], 0.9, (items) => items.quays, index.quayLines)) continue;
      for (const [t0, t1, k] of pieces(line.at, i, 0.8)) stripPiece(sink, left, right, i, t0, t1, SIDEWALK_Y, jitter(SIDEWALK, hashOf(k * 7 + n), 0.05));
      stripPiece(sink, kerbLeft, kerbRight, i, 0, 1, SIDEWALK_Y + 0.0006, KERB);
      edgeFace(sink, inner, i, y, SIDEWALK_Y, KERB_FACE);
      edgeFace(sink, outer, i, WAY_Y, SIDEWALK_Y, SIDEWALK_EDGE);
    }
  });
}

// A footpath or flight of steps: a slab raised to the walking height, in tiles or in step bands.
function path(sink: BackdropSink, index: DetailIndex, way: MapWay, profile: WayProfile, line: Line, segments: readonly number[],
  seed: number): void {
  const look = LOOKS[way.kind], [left, right] = ribbonEdges(line.points, profile.half);
  const top = way.flags & WAY_BRIDGE ? profile.y : SIDEWALK_Y - 0.0005;
  for (const i of segments) {
    // A path across a carriageway is a crossing at road level: the road and its stripes show there.
    const [mx, mz] = lerp2(line.points[i]!, line.points[i + 1]!, 0.5);
    const road = index.nearest(mx, mz, 4, (items) => items.ways, index.wayLines, (other) => DRIVABLE.has(index.ways[other]!.kind));
    if (road && road.distance < wayProfile(index.ways[road.line]!).half) continue;
    for (const [t0, t1, k] of pieces(line.at, i, look.piece)) {
      const color = way.kind === "steps" ? (k % 2 ? look.color : STEP_NOSE) : jitter(look.color, hashOf(seed + k), 0.04);
      stripPiece(sink, left, right, i, t0, t1, top, color);
    }
    if (!(way.flags & WAY_BRIDGE)) for (const edge of [left, right]) edgeFace(sink, edge, i, WAY_Y, top, KERB_FACE);
  }
}

/** The ways of one tile. */
export function drawDetailWays(sink: BackdropSink, index: DetailIndex, items: TileItems): void {
  for (const { line: n, segments } of items.ways) {
    const way = index.ways[n]!, line = index.wayLines[n]!, profile = wayProfile(way);
    if (way.kind === "footway" || way.kind === "steps") {
      path(sink, index, way, profile, line, segments, n * 977);
      continue;
    }
    const look = LOOKS[way.kind], [left, right] = ribbonEdges(line.points, profile.half, 0, false, profile.half * 0.8);
    for (const i of segments)
      for (const [t0, t1, k] of pieces(line.at, i, look.piece))
        stripPiece(sink, left, right, i, t0, t1, profile.y, jitter(look.color, hashOf(n * 7919 + k), way.kind === "main" ? 0.025 : 0.06));
    markings(sink, way, profile, line, segments);
    sidewalks(sink, index, profile, line, segments);
  }
}

// A point on a way's centre line by segment and fraction, and the unit direction there.
export function wayFrame(line: Line, segment: number, t: number): [Point2, Point2] {
  const a = line.points[segment]!, b = line.points[segment + 1] ?? a, length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [lerp2(a, b, t), [(b[0] - a[0]) / length, (b[1] - a[1]) / length]];
}
