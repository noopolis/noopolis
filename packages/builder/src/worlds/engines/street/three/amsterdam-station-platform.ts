// The platforms under Amsterdam Centraal's roofs in the detailed look: worn asphalt with a stone edge, the white safety
// squares and a ribbed guide strip along every track, and stairs with railings in the openings the map leaves.
import { inFootprint, orientedBox } from "../../../shared/layout/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { signedArea } from "../layout/city-map-clip.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { shedFrames } from "../layout/city-map-sheds.ts";
import { Surface, surfaceOf, type SurfaceId } from "../../../shared/three/index.ts";
import { rgb, triangulate, type BackdropSink, type GroundSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { edgeFace, lerp2 } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import { amsterdamHall } from "./amsterdam-train-hall.ts";

const metres = (m: number): number => m / CITY_UNIT;
const ASPHALT = rgb("#474541"), SIDE = rgb("#5a5751"), COPING = rgb("#85827a"), BLOCK = rgb("#cfccc2"), RIB = rgb("#a39e91"), GROOVE = rgb("#5d5a52"), BALLAST = rgb("#4f4c47");
const STEP = rgb("#55524b"), RISER = rgb("#3a3833"), WELL = rgb("#15140f"), RAIL = rgb("#3b403f"), PANEL = rgb("#7d8a8f");
const TRACK_REACH = metres(2.7), RAILING = metres(1.05), RISE = metres(0.17);

interface Edge { a: Point2; b: Point2; length: number; kind: "track" | "seam" | "side"; bare?: true }
interface Plan { covers: Map<MapCover, Edge[]> }
const plans = new WeakMap<CityMap, Plan>();

const between = (a: Point2, b: Point2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

// The ring without the points the map sets on a straight side.
function straightened(ring: readonly Point2[]): readonly Point2[] {
  let points = ring;
  for (let again = true; again && points.length > 4;) {
    const at = points.findIndex((p, i) => projectOnSegment(p, points.at(i - 1)!, points[(i + 1) % points.length]!).distance < metres(0.13));
    again = at >= 0;
    if (again) points = points.filter((_, i) => i !== at);
  }
  return points;
}

// Which edges of each platform run along a track, and which are only the line where two halves of one platform meet.
function planOf(map: CityMap): Plan {
  let plan = plans.get(map);
  if (plan) return plan;
  plans.set(map, (plan = { covers: new Map() }));
  const sheds = shedFrames(map).map(({ building }) => building.rings);
  const covers = map.cover.filter(({ kind, rings: [ring] }) => {
    if (kind !== "platform" || !ring || ring.length < 3) return false;
    return ring.some((a, i) => sheds.some((rings) => inFootprint(lerp2(a, ring[(i + 1) % ring.length]!, 0.5), rings)));
  });
  const tracks = map.rails.filter(({ kind }) => kind === "rail").map(({ points }) => points);
  const near = (p: Point2, line: readonly Point2[], reach: number): boolean => line.some((b, i) => i > 0 && projectOnSegment(p, line[i - 1]!, b).distance < reach);
  for (const cover of covers) {
    const ring = straightened(cover.rings[0]!), others = covers.filter((other) => other !== cover).map(({ rings: [r] }) => [...r!, r![0]!]);
    const edges = ring.flatMap((a, i): Edge[] => {
      const b = ring[(i + 1) % ring.length]!, length = between(a, b), mid = lerp2(a, b, 0.5);
      if (length < 1e-4) return [];
      const kind = others.some((other) => near(mid, other, 0.03)) ? "seam" : tracks.some((track) => near(mid, track, TRACK_REACH)) ? "track" : "side";
      return [{ a, b, length, kind }];
    });
    // Where the map leaves out a platform's own track (the works at 13 and 14), its long outer sides are still its edges.
    if (!edges.some(({ kind }) => kind === "track") && ring.some((p) => tracks.some((track) => near(p, track, metres(10))))) {
      const outer = edges.filter((edge, i) => edge.kind === "side" && edge.length > metres(8) && !isWell(edges, i));
      for (const edge of outer) Object.assign(edge, { kind: "track", bare: true });
    }
    plan.covers.set(cover, edges);
  }
  return plan;
}

// The edges of a platform under the station's roofs. One no track runs along, such as the bus station's, is none of them.
function edgesOf(map: CityMap, cover: MapCover): readonly Edge[] | undefined {
  const edges = amsterdamHall(map) ? planOf(map).covers.get(cover) : undefined;
  return edges?.some(({ kind }) => kind === "track") ? edges : undefined;
}
const inwardOf = (cover: MapCover): number => signedArea(cover.rings[0]!) > 0 ? 1 : -1;
// A hole smaller than a stair is a pillar's foot in the map: the floor runs on round the pillar.
const openingsOf = (cover: MapCover): (readonly Point2[])[] => cover.rings.slice(1).filter((hole) => Math.abs(signedArea(hole)) * CITY_UNIT ** 2 > 12);

/** Paves a platform under the station's roofs, its floor over every street and track bed of the map's ground. */
export function amsterdamStationPaving(ground: GroundSink, map: CityMap, cover: MapCover, y: number): void {
  const edges = edgesOf(map, cover);
  if (!edges) return;
  const inward = inwardOf(cover), floor = surfaceOf(Surface.asphalt);
  for (const [a, b, c] of triangulate([cover.rings[0]!, ...openingsOf(cover)])) {
    ground.triangle(Layer.raisedFloor, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], ASPHALT, floor);
  }
  let along = 0;
  for (const edge of edges) {
    if (edge.kind === "track") trackEdge(ground, edge, inward, y, along);
    if (edge.bare) trackBed(ground, edge, inward);
    along += edge.length;
  }
  // Dark down in the openings, where the stairs go on under the tracks.
  const dark = (corners: readonly Point2[]): void => ground.polygon(Layer.raisedTrack, [corners], GROUND_Y + 0.045, WELL, floor);
  edges.forEach((edge, i) => { if (isWell(edges, i)) dark(wellOf(edge, deepOf(edges, i) + metres(0.1), inward)); });
  for (const hole of openingsOf(cover)) dark(hole);
}

/** Draws the sides, stairs and railings of such a platform; false for any other platform and look. */
export function drawAmsterdamStationPlatform(sink: BackdropSink, map: CityMap, cover: MapCover, y: number): boolean {
  const edges = edgesOf(map, cover);
  if (!edges) return false;
  const ring = cover.rings[0]!, inward = inwardOf(cover);
  const closed = [...ring, ring[0]!];
  for (let i = 0; i + 1 < closed.length; i++) edgeFace(sink, closed, i, GROUND_Y, y, SIDE);
  edges.forEach((edge, i) => {
    if (edge.kind !== "side") return;
    if (isWell(edges, i)) flight(sink, wellOf(edge, deepOf(edges, i), inward), y, true);
    else if (!isWellSide(edges, i)) {
      // It stops short of the platform's edges, clear of the trains.
      const short = metres(0.4) / edge.length;
      if (short < 0.4) railing(sink, lerp2(edge.a, edge.b, short), lerp2(edge.a, edge.b, 1 - short), y);
    }
  });
  for (const hole of openingsOf(cover)) holeStair(sink, hole, y);
  return true;
}

const square = (p: Edge, q: Edge): boolean =>
  Math.abs((p.b[0] - p.a[0]) * (q.b[0] - q.a[0]) + (p.b[1] - p.a[1]) * (q.b[1] - q.a[1])) < 0.35 * p.length * q.length;

// The long side of an opening: two short sides stand square on it.
function isWell(edges: readonly Edge[], i: number): boolean {
  const edge = edges[i]!;
  return edge.kind === "side" && edge.length > metres(3) && edge.length < metres(16) &&
    [edges.at(i - 1)!, edges[(i + 1) % edges.length]!].every((side) => side.kind === "side" && side.length < metres(4.5) && square(edge, side));
}

// How far an opening reaches in from the middle line: one of its short sides may be cut by a pillar.
const deepOf = (edges: readonly Edge[], i: number): number => Math.max(edges.at(i - 1)!.length, edges[(i + 1) % edges.length]!.length);

function isWellSide(edges: readonly Edge[], i: number): boolean {
  const edge = edges[i]!;
  return edge.length < metres(4.5) && [edges.at(i - 1)!, edges[(i + 1) % edges.length]!].some((next) =>
    next.kind === "side" && next.length > metres(3) && next.length < metres(16) && square(edge, next));
}

// The stone edge, the safety squares and the guide strip, `d` metres in from a track's edge.
function trackEdge(ground: GroundSink, { a, b, length }: Edge, inward: number, y: number, along: number): void {
  const nx = -(b[1] - a[1]) / length * inward, nz = (b[0] - a[0]) / length * inward;
  const at = (s: number, d: number, lift: number): Point3 => { const p = lerp2(a, b, s / length); return [p[0] + nx * metres(d), y + lift, p[1] + nz * metres(d)]; };
  const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const strip = (s0: number, s1: number, d0: number, d1: number, color: Rgb, lift: number, surface: SurfaceId = Surface.paint): void =>
    ground.quad(Layer.raisedFloor, at(s0, d0, lift), at(s1, d0, lift), at(s1, d1, lift), at(s0, d1, lift), color, surfaceOf(surface, turn));
  strip(0, length, 0, 0.34, COPING, 0.001, Surface.coping);
  if (length < metres(1)) return;
  strip(0, length, 0.95, 1.27, RIB, 0.003);
  for (const d of [1.02, 1.11, 1.2]) strip(0, length, d - 0.015, d + 0.015, GROOVE, 0.006);
  const step = metres(0.72), size = metres(0.28);
  for (let s = (step - along % step) % step; s + size < length; s += step) strip(s, s + size, 0.46, 0.74, BLOCK, 0.003);
}

// The ballast bed of a track taken up for the works.
function trackBed(ground: GroundSink, { a, b, length }: Edge, inward: number): void {
  const wide = -metres(4.6) * inward / length, nx = -(b[1] - a[1]) * wide, nz = (b[0] - a[0]) * wide, y = GROUND_Y + 0.045;
  ground.quad(Layer.raisedTrack, [a[0], y, a[1]], [b[0], y, b[1]], [b[0] + nx, y, b[1] + nz], [a[0] + nx, y, a[1] + nz], BALLAST, surfaceOf(Surface.gravel));
}

function railing(sink: BackdropSink, a: Point2, b: Point2, y: number): void {
  const length = between(a, b);
  if (length < metres(0.4)) return;
  const face = (t0: number, t1: number, y0: number, y1: number, color: Rgb): void => {
    const p = lerp2(a, b, t0), q = lerp2(a, b, t1);
    sink.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], color, 0.9);
  };
  face(0, 1, y + metres(0.08), y + RAILING - metres(0.07), PANEL);
  face(0, 1, y + RAILING - metres(0.07), y + RAILING, RAIL);
  const posts = Math.max(1, Math.round(length / metres(1.6)));
  for (let k = 0; k <= posts; k++) face(Math.max(0, k / posts - metres(0.03) / length), Math.min(1, k / posts + metres(0.03) / length), y, y + RAILING, RAIL);
}

// A flight down from one end of an opening, dark where it goes under the tracks, with a railing round the other sides.
function flight(sink: BackdropSink, corners: readonly [Point2, Point2, Point2, Point2], y: number, seam: boolean): void {
  const [a, b, c, d] = corners, length = between(a, b), steps = Math.floor((y - GROUND_Y) / RISE), tread = Math.min(metres(0.3), length / (steps + 1));
  const at = (s: number, side: 0 | 1, height: number): Point3 => { const p = side ? lerp2(d, c, s / length) : lerp2(a, b, s / length); return [p[0], height, p[1]]; };
  for (let k = 0; k < steps; k++) {
    const top = y - (k + 1) * RISE, s = k * tread;
    sink.quad(at(s, 0, top), at(s, 1, top), at(s, 1, top + RISE), at(s, 0, top + RISE), RISER, 0.9);
    sink.quad(at(s, 0, top), at(s + tread, 0, top), at(s + tread, 1, top), at(s, 1, top), STEP);
  }
  railing(sink, a, b, y);
  railing(sink, b, c, y);
  if (!seam) railing(sink, c, d, y);
}

// Half an opening cut into the edge where two halves of a platform meet, `edge` its long side. Both halves go down the
// same way: from the end that lies further west.
function wellOf({ a, b, length }: Edge, deep: number, inward: number): [Point2, Point2, Point2, Point2] {
  const nx = (b[1] - a[1]) / length * inward * deep, nz = -(b[0] - a[0]) / length * inward * deep;
  const [from, to] = a[0] < b[0] ? [a, b] : [b, a], out = (p: Point2): Point2 => [p[0] + nx, p[1] + nz];
  return [from, to, out(to), out(from)];
}

function holeStair(sink: BackdropSink, hole: readonly Point2[], y: number): void {
  const { u, v, lo, hi } = orientedBox(hole), p = (s: number, t: number): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
  flight(sink, [p(lo[0], lo[1]), p(hi[0], lo[1]), p(hi[0], hi[1]), p(lo[0], hi[1])], y, false);
}
