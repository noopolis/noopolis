// How the Amsterdam map's ways are drawn (wayProfile: width, height, sidewalks, cycle lanes, lanes), and what the
// detail tiles add to the ground's carriageways and sidewalks (city-ground-ways.ts): the lane lines and cycle
// lane edges painted on the road, and the upright face of the kerb, left out where the kerb crosses another road.
// Everything lies under where walkers (WALK_Y) and vehicles ride.
import { ancientFinishes } from "../layout/ancient-finishes.ts";
import { ancientKerbs } from "./ancient-street-detail.ts";
import { BRIDGE_Y, WALK_Y, WAY_Y } from "../layout/city-map-levels.ts";
import {
  WAY_BRIDGE, WAY_CYCLE_LANE, WAY_ONEWAY, WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT, type WayKind,
} from "../layout/city-map-format.ts";
import type { MapWay } from "../layout/city-map-data.ts";
import { CYCLE_LANE_WIDTH, SIDEWALK_WIDTH, wayHalfWidth, waySidewalkKerbs } from "../layout/city-map-way-width.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { drapedLine } from "./city-terrain-streets.ts";
import { block, edgeFace, lerp2, pieces } from "./city-detail-parts.ts";
import { DRIVABLE, type DetailIndex, type Line, type TileItems } from "./city-detail-index.ts";
import { FILLET_STEPS, filletArc, insideRing, type CoreArm, type CornerFillet } from "./city-junction-cores.ts";
import { Layer, PAINT, type Look } from "./city-ground-layers.ts";
import { cityPalette } from "./city-palettes.ts";
import { surfaceOf } from "../../../shared/three/index.ts";
import { onTramBed } from "./city-tram-beds.ts";
import { kerbBollards, linesKerbs } from "./city-detail-kerb-bollards.ts";
import { doralDrawing } from "./doral-parts.ts";
import { postHitsAmsterdamCar } from "./city-street-props.ts";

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
export { SIDEWALK_WIDTH };
export const KERB_WIDTH = 0.07;
const LINE = 0.028;
const SURFACE = 0.006, SURFACE_STEP = 0.0003, PAINT_Y = 0.0105;
// How finely a kerb's face is cut where it crosses another carriageway.
const KERB_PIECE = 0.4;
export const SIDEWALK_Y = WALK_Y - 0.001;


/** How the detail draws a way: width, height, sidewalks, cycle lanes and lanes. */
export function wayProfile(way: MapWay, city?: string): WayProfile {
  const { kind, flags } = way, bridge = !!(flags & WAY_BRIDGE), oneway = !!(flags & WAY_ONEWAY), drivable = DRIVABLE.has(kind);
  const lanes = way.lanes ?? (kind === "main" ? 2 : kind === "busway" && !oneway ? 2 : 1);
  const cycle = drivable && flags & WAY_CYCLE_LANE ? CYCLE_LANE_WIDTH : 0;
  const half = doralDrawing(city)?.halfWidth(way) ?? wayHalfWidth(way), width = half * 2;
  const sides = flags & (WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT), base = bridge ? BRIDGE_Y : WAY_Y;
  const footStreet = city && !bridge && kind === "pedestrian" && way.name && ancientFinishes(city)?.lavaFootStreets?.includes(way.name);
  const kerbs = footStreet ? [true, true] as const : waySidewalkKerbs(way);
  return { half, y: base + SURFACE + SURFACE_STEP * LIFT[kind], paint: base + PAINT_Y, kerbs, mapped: !!sides,
    cycle: width > 2 * cycle + 0.8 ? cycle : 0, lanes, oneway, drivable };
}

// A strip of paint along segment i of a ribbon, from fraction t0 to t1.
export function paintPiece(sink: GroundSink, left: readonly Point2[], right: readonly Point2[], i: number, t0: number, t1: number,
  y: number, look: Look = PAINT, elev?: (x: number, z: number) => number): void {
  const l0 = left[i], l1 = left[i + 1], r0 = right[i], r1 = right[i + 1];
  if (!l0 || !l1 || !r0 || !r1) return;
  const a = lerp2(l0, l1, t0), b = lerp2(l0, l1, t1), c = lerp2(r0, r1, t1), d = lerp2(r0, r1, t0);
  const h = (p: Point2): number => y + (elev ? elev(p[0], p[1]) : 0);
  sink.quad(Layer.paint, [a[0], h(a), a[1]], [b[0], h(b), b[1]], [c[0], h(c), c[1]], [d[0], h(d), d[1]], look.color,
    surfaceOf(look.surface, Math.atan2(l1[1] - l0[1], l1[0] - l0[0])));
}

// Paint along a line at an offset, solid or dashed (`dash` on, `dash` off), over the given segments, ending at the
// mouths of the junctions it reaches (their cores) and stopping cleanly where it crosses another carriageway.
function paintLine(sink: GroundSink, index: DetailIndex, wayIndex: number, half: number, line: Line, segments: readonly number[],
  offset: number, y: number, look: Look, dash = 0, elev?: (x: number, z: number) => number): void {
  // Where the ground tapers the way, its paint keeps its place across it.
  const ground = index.groundLine(wayIndex), shift = ground ? ground.starts.map((k) => (offset * ground.halfs[k]!) / half) : offset;
  const [left, right] = ribbonEdges(line.points, LINE, shift), [middle] = ribbonEdges(line.points, 0, shift);
  const crossesRoad = (x: number, z: number, ux: number, uz: number): boolean => {
    if (!index.meetsNear(x, z, half + 3.5)) return false;
    const road = index.nearestRoad(x, z, 4, wayIndex);
    if (!road) return false;
    const align = Math.abs(road.along[0] * ux + road.along[1] * uz);
    return align < 0.85 && road.distance < index.groundHalf(road.line, x, z) - 0.02;
  };
  for (const i of segments) {
    const p0 = line.points[i], p1 = line.points[i + 1], m0 = middle[i], m1 = middle[i + 1];
    if (!p0 || !p1 || !m0 || !m1) continue;
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz) || 1;
    const ux = dx / len, uz = dz / len;
    const mid = lerp2(p0, p1, 0.5);
    const nearJunction = index.meetsNear(mid[0], mid[1], len / 2 + half + 3);
    // Lane paint keeps off a tram track's bed.
    const lineMid = lerp2(m0, m1, 0.5), nearTram = onTramBed(index.map, lineMid[0], lineMid[1], Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) / 2 + 0.1);
    const cut = nearJunction || nearTram;
    const spans = index.junctionCores.outside(m0, m1);
    const open = (t: number): boolean => {
      const [x, z] = lerp2(m0, m1, t);
      return (!nearJunction || !crossesRoad(x, z, ux, uz)) && !(nearTram && onTramBed(index.map, x, z, 0.05));
    };
    if (!dash) {
      for (const [s0, s1] of spans) {
        const cuts = cut ? Math.max(1, Math.ceil((len * (s1 - s0)) / 1.2)) : 1, at = (j: number): number => s0 + ((s1 - s0) * j) / cuts;
        let from = -1;
        for (let j = 0; j <= cuts; j++) {
          const on = j < cuts && open(at(j + 0.5));
          if (on && from < 0) from = j;
          if (!on && from >= 0) {
            paintPiece(sink, left, right, i, at(from), at(j), y, look, elev);
            from = -1;
          }
        }
      }
    } else {
      for (const [t0, t1, k] of pieces(line.at, i, dash)) {
        if (k % 2 !== 0) continue;
        for (const [s0, s1] of spans) {
          const a = Math.max(t0, s0), b = Math.min(t1, s1);
          // No stub of a dash shorter than a fifth of it.
          if ((b - a) * len < dash * 0.2 || !open((a + b) / 2)) continue;
          paintPiece(sink, left, right, i, a, b, y, look, elev);
        }
      }
    }
  }
}

// Lane lines of a main road or bus lane, and the dashed edges of the cycle lanes along it.
function markings(sink: GroundSink, index: DetailIndex, wayIndex: number, way: MapWay, profile: WayProfile, line: Line, segments: readonly number[], look: Look,
  elev?: (x: number, z: number) => number): void {
  const { half, cycle, paint, lanes, oneway } = profile;
  if (cycle) for (const side of [1, -1]) paintLine(sink, index, wayIndex, half, line, segments, side * (half - cycle), paint, look, 0.5, elev);
  const doral = doralDrawing(index.map.city);
  if (doral) return doral.markings(way, profile, (offset, colour, dash) =>
    paintLine(sink, index, wayIndex, half, line, segments, offset, paint, colour ? { color: colour, surface: PAINT.surface } : look, dash, elev));
  if (way.kind !== "main" && way.kind !== "busway") return;
  if (half > 1 && !cycle) for (const side of [1, -1]) paintLine(sink, index, wayIndex, half, line, segments, side * (half - 0.12), paint, look, 0, elev);
  const inner = half - cycle;
  if (!oneway && lanes >= 2) paintLine(sink, index, wayIndex, half, line, segments, 0, paint, look, 1.2, elev);
  else for (let lane = 1; lane < lanes; lane++) paintLine(sink, index, wayIndex, half, line, segments, -inner + (2 * inner * lane) / lanes, paint, look, 1.2, elev);
}

// Stone step treads along sloped `steps` ways (e.g. Roman clivi climbing hills).
function clivusSteps(sink: BackdropSink, index: DetailIndex, way: MapWay, line: Line, segments: readonly number[], color: Rgb): void {
  if (!index.map.hasTerrain) return;
  const profile = wayProfile(way), w = profile.half * 2, lift = terrainLayerLift(Layer.path);
  for (const i of segments) {
    const a = line.points[i], b = line.points[i + 1];
    if (!a || !b) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.4) continue;
    const yaw = Math.atan2(dz, dx), count = Math.max(2, Math.round(len / 0.55));
    for (let s = 0; s < count; s++) {
      const t = (s + 0.5) / count, x = a[0] + dx * t, z = a[1] + dz * t;
      const y = SIDEWALK_Y + lift + index.map.groundOffset(x, z);
      block(sink, x, y, z, 0.34, 0.11, w, color, yaw);
    }
  }
}

// The upright face of each kerb, from the carriageway up to the sidewalk, in runs that stop where the kerb crosses
// another carriageway (a side street's mouth), where a junction's kerb return takes over (its zone, tested just on the
// road side of the kerb) and where the ground left the sidewalk out over a quay.
function kerbFaces(sink: BackdropSink, index: DetailIndex, n: number, profile: WayProfile, line: Line, segments: readonly number[], kerbFace: Rgb,
  raised: boolean, bollards: readonly [Rgb, Rgb] | null): void {
  const { half, y } = profile;
  const across = (x: number, z: number): boolean => {
    const road = index.nearestRoad(x, z, 4, n);
    if (road && road.distance < index.groundHalf(road.line, x, z) - 0.02) return true;
    // Raised ancient kerbs also open across non-drivable paved alleys whose junction core road crosses the sidewalk edge.
    return raised && index.junctionCores.near(x, x, z, z).some((c) => insideRing(c.road, x, z));
  };
  const topY = raised ? SIDEWALK_Y + 0.09 : SIDEWALK_Y;
  const lift = terrainLayerLift(Layer.sidewalk);
  const drawFace = (p0: Point2, p1: Point2): void => {
    if (!index.map.hasTerrain) {
      edgeFace(sink, [p0, p1], 0, y, topY, kerbFace);
      return;
    }
    // Follow sloping terrain per endpoint (the line city-ground-ways.ts draws) so kerbs never float.
    const pts = drapedLine(index.map, [p0, p1]);
    for (let k = 0; k + 1 < pts.length; k++) {
      const q0 = pts[k]!, q1 = pts[k + 1]!;
      const dh0 = index.map.groundOffset(q0[0], q0[1]) + lift;
      const dh1 = index.map.groundOffset(q1[0], q1[1]) + lift;
      edgeFace(sink, [q0, q1], 0, y + dh0 - 0.03, topY + dh0, kerbFace, y + dh1 - 0.03, topY + dh1);
    }
  };
  [1, -1].forEach((side, k) => {
    if (!profile.kerbs[k]) return;
    // On the ground's own kerb, where it tapers the way too.
    // Through the points its taper turns at too, so each segment may hold several pieces.
    const ground = index.groundLine(n), points = ground?.points ?? line.points, starts = ground?.starts;
    const at = (d: number): number | number[] => (ground ? ground.halfs.map((h) => side * (h + d)) : side * (half + d));
    const [edge] = ribbonEdges(points, 0, at(0)), [outer] = ribbonEdges(points, 0, at(0.9)), [inner] = ribbonEdges(points, 0, at(-0.06));
    const [probe] = raised ? ribbonEdges(points, 0, at(0.14)) : [edge];
    for (const s of segments) for (let i = starts ? starts[s]! : s, end = starts ? starts[s + 1]! : s + 1; i < end; i++) {
      const a = edge[i], b = edge[i + 1], o = outer[i] && outer[i + 1] && lerp2(outer[i]!, outer[i + 1]!, 0.5);
      if (!a || !b || !o || !inner[i] || !inner[i + 1] || !probe[i] || !probe[i + 1]) continue;
      if (!profile.mapped && index.nearQuay(o[0], o[1], 0.9)) continue;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]), mid = lerp2(a, b, 0.5);
      // A kerb crosses another carriageway only where ways meet.
      const meets = index.meetsNear(mid[0], mid[1], length / 2 + half + 4);
      const spanA = raised ? probe[i]! : inner[i]!, spanB = raised ? probe[i + 1]! : inner[i + 1]!;
      for (const [t0, t1] of index.junctionCores.outside(spanA, spanB, raised ? "kerbed" : true)) {
        const count = meets ? Math.max(1, Math.ceil((length * (t1 - t0)) / KERB_PIECE)) : 1, at = (j: number): number => t0 + ((t1 - t0) * j) / count;
        let from = -1;
        for (let j = 0; j <= count; j++) {
          const p = j < count ? lerp2(probe[i]!, probe[i + 1]!, at(j + 0.5)) : null, open = !!p && (count === 1 || !across(p[0], p[1]));
          if (open && from < 0) from = j;
          if (!open && from >= 0) {
            const p0 = lerp2(a, b, at(from)), p1 = lerp2(a, b, at(j));
            const dh = index.map.hasTerrain ? index.map.groundOffset((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2) + lift : 0;
            drawFace(p0, p1);
            if (raised) ancientKerbs(sink, index, index.ways[n]?.name, p0, p1, side);
            if (bollards) kerbBollards(sink, p0, p1, o, topY + dh, ...bollards, (x, z) => index.inBuilding(x, z) || postHitsAmsterdamCar(sink, index.map, x, z));
            from = -1;
          }
        }
      }
    }
  });
}

/** Whether the corner between arm a and the next arm b gets a kerb and sidewalk round its return: both sides have
 *  sidewalks, the ground keeps them (not over a quay, unless mapped), and no other carriageway runs over the corner
 *  (two halves of a split road meeting in a junction's middle). */
export function kerbedReturn(index: DetailIndex, a: CoreArm, b: CoreArm, fillet: CornerFillet): boolean {
  if (!a.ccw || !b.cw) return false;
  const mid = filletArc(fillet, 2)[1]!;
  if (!a.mapped && !b.mapped && index.nearQuay(mid[0], mid[1], 0.9)) return false;
  return !index.onCarriageway(mid[0], mid[1], 0.05);
}

// The upright face round each kerb return of the junctions standing in the tile, from the road up to the sidewalk.
function kerbReturns(sink: BackdropSink, index: DetailIndex, items: TileItems, kerbFace: Rgb, raised: boolean): void {
  const topY = raised ? SIDEWALK_Y + 0.09 : SIDEWALK_Y, [l, r, n, f] = items.square;
  for (const core of index.junctionCores.centredIn(l, r, n, f))
    core.corners.forEach((corner, i) => {
      const a = core.arms[i]!, b = core.arms[(i + 1) % core.arms.length]!, fillet = corner?.fillet;
      if (!fillet || !(a.profile.drivable || b.profile.drivable) || !kerbedReturn(index, a, b, fillet)) return;
      const arc = filletArc(fillet, FILLET_STEPS);
      const y = Math.min(a.profile.y, b.profile.y);
      for (let k = 0; k < FILLET_STEPS; k++) {
        const p = lerp2(arc[k]!, arc[k + 1]!, 0.5);
        // A return ends where another street's carriageway runs over it.
        if (index.onCarriageway(p[0], p[1], 0.05) || index.junctionCores.onRoad(p[0], p[1], core)) continue;
        if (index.map.hasTerrain) {
          const lift = terrainLayerLift(Layer.sidewalk);
          const dh0 = index.map.groundOffset(arc[k]![0], arc[k]![1]) + lift;
          const dh1 = index.map.groundOffset(arc[k + 1]![0], arc[k + 1]![1]) + lift;
          edgeFace(sink, arc, k, y + dh0 - 0.03, topY + dh0, kerbFace, y + dh1 - 0.03, topY + dh1);
        } else {
          edgeFace(sink, arc, k, y, topY, kerbFace);
        }
      }
    });
}

/** What the detail adds to the ways of one tile: paint on the ground, the kerbs' faces as solids, and sloped steps. */
export function drawDetailWays(sink: BackdropSink, ground: GroundSink, index: DetailIndex, items: TileItems): void {
  const pal = cityPalette(index.map.city), noPaint = !!cityStreetscape(index.map.city)?.noRoadPaint;
  const paintElev = index.map.hasTerrain ? (x: number, z: number): number => index.map.groundOffset(x, z) + terrainLayerLift(Layer.paint) : undefined;
  for (const { line: n, segments } of items.ways) {
    const way = index.ways[n]!, line = index.wayLines[n]!, profile = wayProfile(way, index.map.city);
    if (way.kind === "steps") { clivusSteps(sink, index, way, line, segments, pal.detail.kerb); continue; }
    if (!profile.drivable && !profile.kerbs.some(Boolean)) continue;
    if (!noPaint) markings(ground, index, n, way, profile, line, segments, pal.ground.paint, paintElev);
    const bollards = linesKerbs(index.map.city, way.kind) && !(way.flags & WAY_BRIDGE) ? [pal.detail.bollard, pal.detail.bollardCap] as const : null;
    kerbFaces(sink, index, n, profile, line, segments, pal.detail.kerbFace, !!pal.ground.raisedSidewalks, bollards);
  }
  kerbReturns(sink, index, items, pal.detail.kerbFace, !!pal.ground.raisedSidewalks);
}

// A point on a way's centre line by segment and fraction, and the unit direction there.
export function wayFrame(line: Line, segment: number, t: number): [Point2, Point2] {
  const a = line.points[segment]!, b = line.points[segment + 1] ?? a, length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [lerp2(a, b, t), [(b[0] - a[0]) / length, (b[1] - a[1]) / length]];
}
