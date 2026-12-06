// How the Amsterdam map's ways are drawn (wayProfile: width, height, sidewalks, cycle lanes, lanes), and what the
// detail tiles add to the ground's carriageways and sidewalks (city-ground-ways.ts): the lane lines and cycle
// lane edges painted on the road, and the upright face of the kerb, left out where the kerb crosses another road.
// Everything lies under where walkers (WALK_Y) and vehicles ride.
import { BRIDGE_Y, WALK_Y, WAY_Y } from "../layout/city-map-levels.ts";
import {
  WAY_BRIDGE, WAY_CYCLE_LANE, WAY_ONEWAY, WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT, type WayKind,
} from "../layout/city-map-format.ts";
import type { MapWay } from "../layout/city-map-data.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { backdropWayWidth, ribbonEdges } from "./city-backdrop-lines.ts";
import { type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { edgeFace, lerp2, pieces } from "./city-detail-parts.ts";
import { DRIVABLE, type DetailIndex, type Line, type TileItems } from "./city-detail-index.ts";
import { Layer, PAINT, type Look } from "./city-ground-layers.ts";
import { cityPalette } from "./city-palettes.ts";
import { surfaceOf } from "../../../shared/three/ground-shader.ts";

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

// Each kind's carriageway a hair over the last, so the raised parts stand on the highest.
const LIFT: Record<WayKind, number> = { main: 0, busway: 1, street: 2, service: 3, pedestrian: 4, cycleway: 5, footway: 6, steps: 7 };
export const SIDEWALK_WIDTH = 0.72, KERB_WIDTH = 0.07;
const CYCLE_LANE = 0.62, LINE = 0.028;
const SURFACE = 0.006, SURFACE_STEP = 0.0003, PAINT_Y = 0.0105;
// How finely a kerb's face is cut where it crosses another carriageway.
const KERB_PIECE = 0.4;
export const SIDEWALK_Y = WALK_Y - 0.001;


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
  return { half: width / 2, y: base + SURFACE + SURFACE_STEP * LIFT[kind], paint: base + PAINT_Y, kerbs, mapped: !!sides,
    cycle: width > 2 * cycle + 0.8 ? cycle : 0, lanes, oneway, drivable };
}

// A strip of paint along segment i of a ribbon, from fraction t0 to t1.
export function paintPiece(sink: GroundSink, left: readonly Point2[], right: readonly Point2[], i: number, t0: number, t1: number,
  y: number, look: Look = PAINT): void {
  const l0 = left[i], l1 = left[i + 1], r0 = right[i], r1 = right[i + 1];
  if (!l0 || !l1 || !r0 || !r1) return;
  const a = lerp2(l0, l1, t0), b = lerp2(l0, l1, t1), c = lerp2(r0, r1, t1), d = lerp2(r0, r1, t0);
  sink.quad(Layer.paint, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]], look.color,
    surfaceOf(look.surface, Math.atan2(l1[1] - l0[1], l1[0] - l0[0])));
}

// Paint along a line at an offset, solid or dashed (`dash` on, `dash` off), over the given segments.
function paintLine(sink: GroundSink, line: Line, segments: readonly number[], offset: number, y: number, look: Look, dash = 0): void {
  const [left, right] = ribbonEdges(line.points, LINE, offset);
  for (const i of segments)
    if (!dash) paintPiece(sink, left, right, i, 0, 1, y, look);
    else for (const [t0, t1, k] of pieces(line.at, i, dash)) if (k % 2 === 0) paintPiece(sink, left, right, i, t0, t1, y, look);
}

// Lane lines of a main road or bus lane, and the dashed edges of the cycle lanes along it.
function markings(sink: GroundSink, way: MapWay, profile: WayProfile, line: Line, segments: readonly number[], look: Look): void {
  const { half, cycle, paint, lanes, oneway } = profile;
  if (cycle) for (const side of [1, -1]) paintLine(sink, line, segments, side * (half - cycle), paint, look, 0.5);
  if (way.kind !== "main" && way.kind !== "busway") return;
  if (half > 1 && !cycle) for (const side of [1, -1]) paintLine(sink, line, segments, side * (half - 0.12), paint, look);
  const inner = half - cycle;
  if (!oneway && lanes >= 2) paintLine(sink, line, segments, 0, paint, look, 1.2);
  else for (let lane = 1; lane < lanes; lane++) paintLine(sink, line, segments, -inner + (2 * inner * lane) / lanes, paint, look, 1.2);
}

// The upright face of each kerb, from the carriageway up to the sidewalk, in runs that stop where the kerb crosses
// another carriageway (a side street's mouth) and where the ground left the sidewalk out over a quay.
function kerbFaces(sink: BackdropSink, index: DetailIndex, n: number, profile: WayProfile, line: Line, segments: readonly number[], kerbFace: Rgb): void {
  const { half, y } = profile;
  const across = (x: number, z: number): boolean => {
    const road = index.nearestRoad(x, z, 4, n);
    return !!road && road.distance < wayProfile(index.ways[road.line]!).half - 0.02;
  };
  [1, -1].forEach((side, k) => {
    if (!profile.kerbs[k]) return;
    const [edge] = ribbonEdges(line.points, 0, side * half), [outer] = ribbonEdges(line.points, 0, side * (half + 0.9));
    for (const i of segments) {
      const a = edge[i], b = edge[i + 1], o = outer[i] && outer[i + 1] && lerp2(outer[i]!, outer[i + 1]!, 0.5);
      if (!a || !b || !o) continue;
      if (!profile.mapped && index.nearQuay(o[0], o[1], 0.9)) continue;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]), mid = lerp2(a, b, 0.5);
      // A kerb crosses another carriageway only where ways meet.
      const count = index.meetsNear(mid[0], mid[1], length / 2 + half + 4) ? Math.max(1, Math.ceil(length / KERB_PIECE)) : 1;
      let from = -1;
      for (let j = 0; j <= count; j++) {
        const at = j < count ? lerp2(a, b, (j + 0.5) / count) : null, open = !!at && (count === 1 || !across(at[0], at[1]));
        if (open && from < 0) from = j;
        if (!open && from >= 0) {
          edgeFace(sink, [lerp2(a, b, from / count), lerp2(a, b, j / count)], 0, y, SIDEWALK_Y, kerbFace);
          from = -1;
        }
      }
    }
  });
}

/** What the detail adds to the ways of one tile: paint on the ground, the kerbs' faces as solids. */
export function drawDetailWays(sink: BackdropSink, ground: GroundSink, index: DetailIndex, items: TileItems): void {
  const pal = cityPalette(index.map.city);
  for (const { line: n, segments } of items.ways) {
    const way = index.ways[n]!, line = index.wayLines[n]!, profile = wayProfile(way);
    if (!DRIVABLE.has(way.kind)) continue;
    markings(ground, way, profile, line, segments, pal.ground.paint);
    kerbFaces(sink, index, n, profile, line, segments, pal.detail.kerbFace);
  }
}

// A point on a way's centre line by segment and fraction, and the unit direction there.
export function wayFrame(line: Line, segment: number, t: number): [Point2, Point2] {
  const a = line.points[segment]!, b = line.points[segment + 1] ?? a, length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [lerp2(a, b, t), [(b[0] - a[0]) / length, (b[1] - a[1]) / length]];
}
