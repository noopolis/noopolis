// The ways of the Amsterdam ground at their true widths: carriageways (clinker streets, asphalt main roads, setts in
// the pedestrian streets) with their sidewalks, granite kerbs and red cycle lanes, footpaths and cycle tracks, and
// the junctions between them. Each piece goes to its layer (city-ground-layers.ts), so where two ways meet the
// later layer covers the earlier: a crossing street's carriageway cuts through the sidewalks, and the kerbs run on
// round the corner. The outer corner where two ways meet at an angle is filled with a mitre, its sidewalk and kerb
// with it.
import { finishSteps, type WorkSteps } from "../../../contract/steps.ts";
import { BRIDGE_Y } from "../layout/city-map-levels.ts";
import { COVER_KINDS, WAY_BRIDGE, WAY_TUNNEL, type CoverKind } from "../layout/city-map-format.ts";
import type { CityMap, MapCover, MapWay } from "../layout/city-map-data.ts";
import { bridgeOffset, subdivideLine } from "../layout/city-map-terrain.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { surfaceOf } from "../../../shared/three/ground-shader.ts";
import { backdropWayWidth, ribbonEdges } from "./city-backdrop-lines.ts";
import type { GroundSink } from "./city-backdrop-sink.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { inside, lineOf, type DetailIndex } from "./city-detail-index.ts";
import { KERB_WIDTH, SIDEWALK_WIDTH, SIDEWALK_Y, wayProfile, type WayProfile } from "./city-detail-streets.ts";
import { AMSTERDAM_GROUND, Layer, type GroundPalette, type Look } from "./city-ground-layers.ts";

const carriageLook = (palette: GroundPalette): Partial<Record<MapWay["kind"], Look>> => ({
  main: palette.asphalt, busway: palette.busway, street: palette.clinker, service: palette.service, pedestrian: palette.pedestrian,
});
const pathLook = (palette: GroundPalette): Partial<Record<MapWay["kind"], Look>> => ({
  footway: palette.footway, steps: palette.steps, cycleway: palette.cycle,
});
// A footpath through these is a park path; across a square it is only a route, and draws nothing.
const PARK = new Set<CoverKind>(["grass", "garden", "trees", "pitch", "playground", "flowerbed"]);
const OPEN = new Set<CoverKind>(["square"]);

/** Land cover under a point, for a footpath to know what it crosses. */
export type CoverAt = (x: number, z: number) => MapCover | undefined;

/** A way meeting a junction: its heading away from the junction, how wide it is, and its sidewalks on the side
 *  turning counter-clockwise (by increasing angle) and clockwise. */
export interface Arm {
  heading: Point2; angle: number; profile: WayProfile; ccw: boolean; cw: boolean; mapped: boolean; layer: number; look: Look;
}
export interface Junction { at: Point2; arms: Arm[] }

const carriage = (way: MapWay): boolean => !(way.flags & WAY_TUNNEL) && way.points.length > 1
  && ["main", "busway", "street", "service", "pedestrian"].includes(way.kind);
const carriageLayer = (way: MapWay): number => way.kind === "main" || way.kind === "busway" ? Layer.main : Layer.minor;

/** Every point where two or more carriageways meet, with their arms in order of angle. */
export function junctionsOf(ways: readonly MapWay[], palette: GroundPalette = AMSTERDAM_GROUND): Junction[] {
  return finishSteps(junctionsInSteps(ways, palette));
}

// The same, pausing every few hundred ways.
export function* junctionsInSteps(ways: readonly MapWay[], palette: GroundPalette = AMSTERDAM_GROUND): WorkSteps<Junction[]> {
  const nodes = new Map<string, { at: Point2; ways: Set<MapWay>; arms: Arm[] }>(), looks = carriageLook(palette);
  for (const [index, way] of ways.entries()) {
    if (index % 800 === 799) yield;
    if (!carriage(way)) continue;
    const profile = wayProfile(way), points = way.points, layer = carriageLayer(way), look = looks[way.kind]!;
    points.forEach((at, i) => {
      const key = Math.round(at[0] * 10) + "," + Math.round(at[1] * 10);
      let node = nodes.get(key);
      if (!node) nodes.set(key, (node = { at, ways: new Set(), arms: [] }));
      node.ways.add(way);
      for (const [to, forward] of [[points[i + 1], true], [points[i - 1], false]] as const) {
        if (!to) continue;
        const dx = to[0] - at[0], dz = to[1] - at[1], length = Math.hypot(dx, dz);
        if (length < 1e-6) continue;
        const [left, right] = profile.kerbs;
        node.arms.push({ heading: [dx / length, dz / length], angle: Math.atan2(dz, dx), profile,
          ccw: forward ? left : right, cw: forward ? right : left, mapped: profile.mapped, layer, look });
      }
    });
  }
  yield;
  return [...nodes.values()].filter((node) => node.ways.size > 1 && node.arms.length > 1)
    .map(({ at, arms }) => ({ at, arms: arms.sort((a, b) => a.angle - b.angle) }));
}

// A flat ribbon along a line (or subdivided terrain-hugging ribbon on hilly maps), each piece laid along its segment.
function ribbon(sink: GroundSink, layer: number, line: readonly Point2[], half: number, offset: number, y: number, look: Look,
  keep: (a: Point2, b: Point2) => boolean = () => true, map?: CityMap, isBridge = false): void {
  const terrain = !!map?.hasTerrain;
  const pts = terrain ? subdivideLine(line, 6) : line;
  const [left, right] = ribbonEdges(pts, half, offset);
  const lift = terrain ? terrainLayerLift(layer) : 0;
  const start = pts[0]!, end = pts.at(-1)!;
  const nSeg = Math.max(1, pts.length - 1);
  const yAt = (p: Point2, i: number): number => {
    if (!terrain || !map) return y;
    const h = isBridge ? bridgeOffset(start, end, i / nSeg, map.groundOffset, 0.55) : map.groundOffset(p[0], p[1]);
    return y + lift + h;
  };
  for (let i = 0; i + 1 < left.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    if (a[0] === b[0] && a[1] === b[1]) continue;
    if (!keep(a, b)) continue;
    const l0 = left[i]!, l1 = left[i + 1]!, r1 = right[i + 1]!, r0 = right[i]!, surface = surfaceOf(look.surface, Math.atan2(b[1] - a[1], b[0] - a[0]));
    sink.quad(layer, [l0[0], yAt(l0, i), l0[1]], [l1[0], yAt(l1, i + 1), l1[1]], [r1[0], yAt(r1, i + 1), r1[1]], [r0[0], yAt(r0, i), r0[1]], look.color, surface);
  }
}

// The line without repeated points.
const cleaned = (points: readonly Point2[]): Point2[] =>
  points.filter((p, i) => i === 0 || p[0] !== points[i - 1]![0] || p[1] !== points[i - 1]![1]);

/** A carriageway with its bridge deck, cycle lanes, sidewalks and kerbs; a pedestrian street leaves the squares it
 *  crosses as they are. */
function carriageway(sink: GroundSink, detail: DetailIndex, way: MapWay, coverAt: CoverAt, palette: GroundPalette, map?: CityMap): void {
  const profile = wayProfile(way), look = carriageLook(palette)[way.kind]!, { half, y } = profile;
  const line = way.kind === "pedestrian" ? lineOf(way.points).points : cleaned(way.points);
  if (line.length < 2) return;
  const bridge = !!(way.flags & WAY_BRIDGE);
  const open = (a: Point2, b: Point2): boolean => way.kind !== "pedestrian" || !OPEN.has(coverAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)?.kind ?? "parking");
  if (bridge) ribbon(sink, Layer.minor, line, backdropWayWidth(way.kind) / 2, 0, BRIDGE_Y + 0.002, palette.deck, undefined, map, true);
  ribbon(sink, carriageLayer(way), line, half, 0, y, look, open, map, bridge);
  if (profile.cycle) for (const side of [1, -1]) ribbon(sink, Layer.lane, line, profile.cycle / 2, side * (half - profile.cycle / 2), y, palette.cycle, undefined, map, bridge);
  [1, -1].forEach((side, n) => {
    if (!profile.kerbs[n]) return;
    // Sidewalks the map does not give are left out where they would stand over a canal's quay.
    const keep = (a: Point2, b: Point2): boolean => {
      if (profile.mapped) return true;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, reach = side * (half + SIDEWALK_WIDTH);
      const x = (a[0] + b[0]) / 2 - (dz / length) * reach, z = (a[1] + b[1]) / 2 + (dx / length) * reach;
      return !detail.nearQuay(x, z, 0.9);
    };
    ribbon(sink, Layer.sidewalk, line, SIDEWALK_WIDTH / 2, side * (half + SIDEWALK_WIDTH / 2), SIDEWALK_Y, palette.sidewalk, keep, map, bridge);
    ribbon(sink, Layer.kerb, line, KERB_WIDTH / 2, side * (half + KERB_WIDTH / 2), SIDEWALK_Y, palette.kerb, keep, map, bridge);
  });
}

// A footpath, flight of steps or cycle track; footpaths through a park are gravel, across a square nothing.
function path(sink: GroundSink, way: MapWay, coverAt: CoverAt, palette: GroundPalette, map?: CityMap): void {
  const bridge = !!(way.flags & WAY_BRIDGE);
  const profile = wayProfile(way), y = bridge ? profile.y : SIDEWALK_Y - 0.0005;
  if (way.kind !== "footway") {
    ribbon(sink, Layer.path, cleaned(way.points), profile.half, 0, y, pathLook(palette)[way.kind]!, undefined, map, bridge);
    return;
  }
  const { points } = lineOf(way.points), under = (a: Point2, b: Point2): CoverKind | undefined => coverAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)?.kind;
  ribbon(sink, Layer.path, points, profile.half, 0, y, palette.footway, (a, b) => { const kind = under(a, b); return !kind || (!PARK.has(kind) && !OPEN.has(kind)); }, map, bridge);
  ribbon(sink, Layer.path, points, profile.half, 0, y, palette.parkPath, (a, b) => { const kind = under(a, b); return !!kind && PARK.has(kind); }, map, bridge);
}

/** The ways a ground tile owns. */
export function drawGroundWays(sink: GroundSink, detail: DetailIndex, ways: readonly MapWay[], coverAt: CoverAt,
  palette: GroundPalette = AMSTERDAM_GROUND, map?: CityMap): void {
  const cars = carriageLook(palette), paths = pathLook(palette);
  for (const way of ways) {
    if (way.flags & WAY_TUNNEL || way.points.length < 2) continue;
    if (cars[way.kind]) carriageway(sink, detail, way, coverAt, palette, map);
    else if (paths[way.kind]) path(sink, way, coverAt, palette, map);
  }
}

// Where the edges of two arms, pushed out to their half widths plus `extra`, meet: the mitre on the outer side of
// the turn from arm a counter-clockwise to arm b, or null where it would reach too far (then a bevel serves).
function mitre(at: Point2, a: Arm, b: Arm, extra: number): { from: Point2; to: Point2; tip: Point2 | null } {
  const ha = a.profile.half + extra, hb = b.profile.half + extra;
  const na: Point2 = [-a.heading[1], a.heading[0]], nb: Point2 = [b.heading[1], -b.heading[0]];
  const from: Point2 = [at[0] + na[0] * ha, at[1] + na[1] * ha], to: Point2 = [at[0] + nb[0] * hb, at[1] + nb[1] * hb];
  const det = b.heading[0] * a.heading[1] - b.heading[1] * a.heading[0];
  if (Math.abs(det) < 0.05) return { from, to, tip: null };
  const rx = to[0] - from[0], rz = to[1] - from[1], t = (-rx * b.heading[1] + b.heading[0] * rz) / det;
  if (t > 0.01 || -t > 3 * Math.max(ha, hb)) return { from, to, tip: null };
  return { from, to, tip: [from[0] + a.heading[0] * t, from[1] + a.heading[1] * t] };
}

/** The outer corners of the junctions a ground tile owns: carriageway, and sidewalk and kerb where both ways have one. */
export function drawJunctions(sink: GroundSink, detail: DetailIndex, junctions: readonly Junction[],
  palette: GroundPalette = AMSTERDAM_GROUND, map?: CityMap): void {
  const terrain = !!map?.hasTerrain;
  for (const { at, arms } of junctions)
    arms.forEach((a, i) => {
      const b = arms[(i + 1) % arms.length]!;
      let gap = b.angle - a.angle;
      if (gap <= 0) gap += 2 * Math.PI;
      if (gap <= Math.PI + 0.1) return;
      const y = Math.min(a.profile.y, b.profile.y), top = a.layer >= b.layer ? a : b;
      const corner = (layer: number, extra: number, height: number, part: Look): void => {
        const { from, to, tip } = mitre(at, a, b, extra), surface = surfaceOf(part.surface, a.angle);
        const lift = terrain ? terrainLayerLift(layer) : 0;
        const p = (q: Point2): [number, number, number] => [q[0], height + lift + (terrain && map ? map.groundOffset(q[0], q[1]) : 0), q[1]];
        if (tip) sink.quad(layer, p(at), p(from), p(tip), p(to), part.color, surface);
        else sink.triangle(layer, p(at), p(from), p(to), part.color, surface);
      };
      if (a.ccw && b.cw) {
        const { tip } = mitre(at, a, b, SIDEWALK_WIDTH);
        const probe = tip ?? at;
        if (a.mapped || b.mapped || !detail.nearQuay(probe[0], probe[1], 0.9)) {
          corner(Layer.sidewalk, SIDEWALK_WIDTH, SIDEWALK_Y, palette.sidewalk);
          corner(Layer.kerb, KERB_WIDTH, SIDEWALK_Y, palette.kerb);
        }
      }
      // The kerb fills out to its outer edge and the carriageway covers all but the kerb's band.
      corner(top.layer, 0, y, top.look);
    });
}

/** Land cover by point, from a list of covers near enough to ask. */
export function coverLookup(covers: readonly MapCover[]): CoverAt {
  return (x, z) => {
    let found: MapCover | undefined;
    for (const cover of covers) {
      const [l, r, n, f] = cover.box;
      if (x < l || x > r || z < n || z > f) continue;
      if (!inside(cover.rings[0] ?? [], x, z) || cover.rings.slice(1).some((hole) => inside(hole, x, z))) continue;
      // Later kinds lie over earlier ones.
      if (!found || COVER_KINDS.indexOf(cover.kind) > COVER_KINDS.indexOf(found.kind)) found = cover;
    }
    return found;
  };
}
