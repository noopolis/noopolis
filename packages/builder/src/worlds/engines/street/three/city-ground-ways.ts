// The ways of the Amsterdam ground at their true widths: carriageways (clinker streets, asphalt main roads, setts in
// the pedestrian streets) with their sidewalks, granite kerbs and red cycle lanes, footpaths and cycle tracks, and
// the junctions between them. Each piece goes to its layer (city-ground-layers.ts), so where two ways meet the
// later layer covers the earlier: a crossing street's carriageway cuts through the sidewalks, and the kerbs run on
// round the corner. The outer corner where two ways meet at an angle is filled with a mitre, its sidewalk and kerb
// with it.
import { doralDrawing } from "./doral-parts.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { BRIDGE_Y } from "../layout/city-map-levels.ts";
import { RAISED_KERB_EXTRA, RAISED_KERB_SCALE, RAISED_SIDEWALK_LIFT } from "../layout/city-ground-level.ts";
import { COVER_KINDS, WAY_BRIDGE, WAY_TUNNEL, type CoverKind } from "../layout/city-map-format.ts";
import type { CityMap, MapCover, MapWay } from "../layout/city-map-data.ts";
import { bridgeOffset, subdivideLine } from "../layout/city-map-terrain.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { ruttedBasalt, surfaceOf } from "../../../shared/three/index.ts";
import { deckWidth } from "../layout/city-map-way-width.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import type { GroundSink } from "./city-backdrop-sink.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { inside, lineOf, type DetailIndex } from "./city-detail-index.ts";
import { KERB_WIDTH, SIDEWALK_WIDTH, SIDEWALK_Y, wayProfile } from "./city-detail-streets.ts";
import { AMSTERDAM_GROUND, CONCRETE_PAVERS, Layer, type GroundPalette, type Look } from "./city-ground-layers.ts";
import { deckOffset } from "./city-terrain-streets.ts";
import { drawSmoothJunctions, type JunctionArm } from "./city-ground-junctions.ts";
import { insideRing, type JunctionCores } from "./city-junction-cores.ts";
import { drawnPoints, isCarriageway } from "../layout/city-way-drawn.ts";
import { streetIndex } from "../layout/city-street-tiles.ts";
import { taperedLine, variableRibbonEdges, wayAdjustmentsInSteps, wayAdjustmentsOf, type WayAdjustment } from "./city-ground-tapers.ts";

const carriageLook = (palette: GroundPalette): Partial<Record<MapWay["kind"], Look>> => ({
  main: palette.asphalt, busway: palette.busway, street: palette.clinker, service: palette.service, pedestrian: palette.pedestrian,
});
function resolvedWayLook(wayIndex: number, kind: MapWay["kind"], palette: GroundPalette, waySurfaces?: string): Look {
  const code = wayIndex >= 0 ? waySurfaces?.[wayIndex] : undefined;
  if (code === "a") return palette.asphalt;
  if (code === "b") return palette.clinker;
  if (code === "t") return palette.sidewalk;
  if (code === "c") return CONCRETE_PAVERS;
  return carriageLook(palette)[kind]!;
}
export function applyWaySurfaces(junctions: readonly Junction[], palette: GroundPalette, waySurfaces: string): void {
  for (const j of junctions) for (const arm of j.arms) if (arm.wayIndex !== undefined && arm.wayKind) arm.look = resolvedWayLook(arm.wayIndex, arm.wayKind, palette, waySurfaces);
}
const pathLook = (palette: GroundPalette): Partial<Record<MapWay["kind"], Look>> => ({
  footway: palette.footway, steps: palette.steps, cycleway: palette.cycle,
});
// A footpath through these is a park path; across a square it is only a route, and draws nothing.
const PARK = new Set<CoverKind>(["grass", "garden", "trees", "pitch", "playground", "flowerbed"]);
const OPEN = new Set<CoverKind>(["square"]);

/** Land cover under a point, for a footpath to know what it crosses. */
export type CoverAt = (x: number, z: number) => MapCover | undefined;

/** Whether a way paves its own ground between two points: a pedestrian street leaves the squares it crosses as they are. */
export const pavesAt = (way: MapWay, coverAt: CoverAt) => (a: Point2, b: Point2): boolean =>
  way.kind !== "pedestrian" || !OPEN.has(coverAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)?.kind ?? "parking");

/** A way meeting a junction: its heading away from the junction, how wide it is, and its sidewalks on the side
 *  turning counter-clockwise (by increasing angle) and clockwise. */
export type Arm = JunctionArm;
export interface Junction { at: Point2; arms: Arm[] }

const carriageLayer = (way: MapWay): number => way.kind === "main" || way.kind === "busway" ? Layer.main : Layer.minor;

/** Every point where two or more carriageways meet, with their arms in order of angle. */
export function junctionsOf(ways: readonly MapWay[], palette: GroundPalette = AMSTERDAM_GROUND, cityId?: string, coverAt?: CoverAt): Junction[] {
  return finishSteps(junctionsInSteps(ways, palette, cityId, coverAt));
}

// The same, pausing every few hundred ways.
export function* junctionsInSteps(ways: readonly MapWay[], palette: GroundPalette = AMSTERDAM_GROUND, cityId?: string, coverAt?: CoverAt, waySurfaces?: string): WorkSteps<Junction[]> {
  const { mergeTaperRatio } = cityRoadNorms(cityId);
  const adjustments = yield* wayAdjustmentsInSteps(ways, mergeTaperRatio);
  const nodes = new Map<number, { at: Point2; ways: Set<MapWay>; arms: Arm[] }>();
  for (const [index, way] of ways.entries()) {
    if (index % 400 === 399) yield;
    if (!isCarriageway(way)) continue;
    const profile = wayProfile(way, cityId), points = way.points, layer = carriageLayer(way), look = resolvedWayLook(index, way.kind, palette, waySurfaces);
    const adj = adjustments.get(way);
    points.forEach((at, i) => {
      const key = (Math.round(at[0] * 10) + 131072) * 262144 + (Math.round(at[1] * 10) + 131072);
      let node = nodes.get(key);
      const endAdj = i === 0 ? adj?.start : i === points.length - 1 ? adj?.end : undefined;
      const effectiveHalf = endAdj?.targetHalf ?? profile.half;
      for (const [to, forward] of [[points[i + 1], true], [points[i - 1], false]] as const) {
        if (!to) continue;
        if (way.kind === "pedestrian" && coverAt && OPEN.has(coverAt((at[0] + to[0]) / 2, (at[1] + to[1]) / 2)?.kind ?? "parking")) continue;
        const dx = to[0] - at[0], dz = to[1] - at[1], length = Math.hypot(dx, dz);
        if (length < 1e-6) continue;
        if (!node) nodes.set(key, (node = { at, ways: new Set(), arms: [] }));
        node.ways.add(way);
        const [left, right] = profile.kerbs;
        node.arms.push({ heading: [dx / length, dz / length], angle: Math.atan2(dz, dx), profile, effectiveHalf, segLen: length,
          ccw: forward ? left : right, cw: forward ? right : left, mapped: profile.mapped, forward, setback: endAdj?.setback ?? 0, layer, look, wayIndex: index, wayKind: way.kind as Arm["wayKind"] });
      }
    });
  }
  yield;
  return [...nodes.values()].filter((node) => node.ways.size > 1 && node.arms.length > 1)
    .map(({ at, arms }) => ({ at, arms: arms.sort((a, b) => a.angle - b.angle) }));
}

function emitRibbon(sink: GroundSink, layer: number, pts: readonly Point2[], left: readonly Point2[], right: readonly Point2[],
  y: number, look: Look, keep: (a: Point2, b: Point2) => boolean = () => true, map?: CityMap, isBridge = false): void {
  const terrain = !!map?.hasTerrain;
  const lift = terrain ? terrainLayerLift(layer) : 0;
  const start = pts[0]!, end = pts.at(-1)!, nSeg = Math.max(1, pts.length - 1);
  const yAt = (p: Point2, i: number): number => {
    if (!terrain || !map) return y;
    const h = isBridge ? deckOffset(map, p, bridgeOffset(start, end, i / nSeg, map.groundOffset, 0.55)) : map.groundOffset(p[0], p[1]);
    return y + lift + h;
  };
  for (let i = 0; i + 1 < left.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    if (a[0] === b[0] && a[1] === b[1]) continue;
    if (!keep(a, b)) continue;
    const l0 = left[i]!, l1 = left[i + 1]!, r1 = right[i + 1]!, r0 = right[i]!, surface = surfaceOf(look.surface, Math.atan2(b[1] - a[1], b[0] - a[0]));
    if (look.cartGauge && !isBridge) {
      // Interpolate the signed kerb distance in wheel gauges on the road triangles themselves.
      // Mitres stretch a corner, so measure across the segment normal instead of along the mitre.
      const dx = b[0] - a[0], dz = b[1] - a[1], scale = look.cartGauge * Math.hypot(dx, dz);
      const put = (p: Point2, k: number): void => {
        const c = pts[k]!, across = ((p[1] - c[1]) * dx - (p[0] - c[0]) * dz) / scale;
        sink.vertex(layer, p[0], yAt(p, k), p[1], look.color, ruttedBasalt(across));
      };
      put(l0, i); put(l1, i + 1); put(r1, i + 1);
      put(l0, i); put(r1, i + 1); put(r0, i);
      continue;
    }
    sink.quad(layer, [l0[0], yAt(l0, i), l0[1]], [l1[0], yAt(l1, i + 1), l1[1]], [r1[0], yAt(r1, i + 1), r1[1]], [r0[0], yAt(r0, i), r0[1]], look.color, surface);
  }
}

// A flat ribbon along a line (or subdivided terrain-hugging ribbon on hilly maps), each piece laid along its segment.
function ribbon(sink: GroundSink, layer: number, line: readonly Point2[], half: number, offset: number, y: number, look: Look,
  keep: (a: Point2, b: Point2) => boolean = () => true, map?: CityMap, isBridge = false): void {
  const pts = map?.hasTerrain ? subdivideLine(line, 6) : line;
  const [left, right] = ribbonEdges(pts, half, offset);
  emitRibbon(sink, layer, pts, left, right, y, look, keep, map, isBridge);
}

function variableRibbon(sink: GroundSink, layer: number, pts: readonly Point2[], halfs: readonly number[],
  widthAt: (h: number) => number, offsetAt: (h: number) => number, y: number, look: Look,
  keep: (a: Point2, b: Point2) => boolean = () => true, map?: CityMap, isBridge = false): void {
  const [left, right] = variableRibbonEdges(pts, halfs, widthAt, offsetAt);
  emitRibbon(sink, layer, pts, left, right, y, look, keep, map, isBridge);
}

// The spans both span lists cover.
const bothSpans = (a: readonly (readonly [number, number])[], b: readonly (readonly [number, number])[]): [number, number][] =>
  a.flatMap(([a0, a1]) => b.flatMap(([b0, b1]): [number, number][] => (Math.max(a0, b0) < Math.min(a1, b1) ? [[Math.max(a0, b0), Math.min(a1, b1)]] : [])));

// The runs of a line (with its half-widths) whose offset lines all lie outside every junction core.
function outsideCores(cores: JunctionCores, points: readonly Point2[], halfs: readonly number[], offsetsAt: readonly ((h: number) => number)[]):
  { points: Point2[]; halfs: number[] }[] {
  const lines = offsetsAt.map((offsetAt) => variableRibbonEdges(points, halfs, () => 0, offsetAt)[0]);
  const runs: { points: Point2[]; halfs: number[] }[] = [];
  let run: { points: Point2[]; halfs: number[] } | null = null;
  const close = (): void => {
    if (run && run.points.length > 1) runs.push(run);
    run = null;
  };
  const at = (i: number, t: number): [Point2, number] =>
    [[points[i]![0] + (points[i + 1]![0] - points[i]![0]) * t, points[i]![1] + (points[i + 1]![1] - points[i]![1]) * t], halfs[i]! + (halfs[i + 1]! - halfs[i]!) * t];
  for (let i = 0; i + 1 < points.length; i++) {
    const spans = lines.map((line) => cores.outside(line[i]!, line[i + 1]!)).reduce(bothSpans);
    if (!spans.length) close();
    for (const [t0, t1] of spans) {
      if (!run || t0 > 0) {
        close();
        const [p, h] = at(i, t0);
        run = { points: [p], halfs: [h] };
      }
      const [p, h] = at(i, t1);
      run.points.push(p);
      run.halfs.push(h);
      if (t1 < 1) close();
    }
  }
  close();
  return runs;
}

// The runs of a raised ancient sidewalk outside kerbed returns and any crossing carriageway, matching kerbFaces.
function raisedSidewalkRuns(detail: DetailIndex, wayIndex: number, points: readonly Point2[], halfs: readonly number[], side: number,
  maxHalf: number): { points: Point2[]; halfs: number[] }[] {
  const [probe] = variableRibbonEdges(points, halfs, () => 0, (h) => side * (h + 0.14));
  const runs: { points: Point2[]; halfs: number[] }[] = [];
  let run: { points: Point2[]; halfs: number[] } | null = null;
  const close = (): void => {
    if (run && run.points.length > 1) runs.push(run);
    run = null;
  };
  const at = (i: number, t: number): [Point2, number] =>
    [[points[i]![0] + (points[i + 1]![0] - points[i]![0]) * t, points[i]![1] + (points[i + 1]![1] - points[i]![1]) * t],
      halfs[i]! + (halfs[i + 1]! - halfs[i]!) * t];
  const crosses = (x: number, z: number): boolean => {
    const road = detail.nearestRoad(x, z, 4, wayIndex);
    if (road && road.distance < detail.groundHalf(road.line, x, z) - 0.02) return true;
    return detail.junctionCores.near(x, x, z, z).some((c) => insideRing(c.road, x, z));
  };
  const pushSpan = (i: number, t0: number, t1: number): void => {
    if (!run || t0 > 0) {
      close();
      const [p, h] = at(i, t0);
      run = { points: [p], halfs: [h] };
    }
    const [p, h] = at(i, t1);
    run.points.push(p);
    run.halfs.push(h);
    if (t1 < 1) close();
  };
  for (let i = 0; i + 1 < points.length; i++) {
    const a = probe[i]!, b = probe[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const meets = detail.meetsNear((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, len / 2 + maxHalf + 4);
    const spans = detail.junctionCores.outside(a, b, "kerbed");
    if (!spans.length) { close(); continue; }
    for (const [s0, s1] of spans) {
      const pieces = meets ? Math.max(1, Math.ceil((len * (s1 - s0)) / 0.4)) : 1;
      const frac = (j: number): number => s0 + ((s1 - s0) * j) / pieces;
      let from = -1;
      for (let j = 0; j <= pieces; j++) {
        const tm = j < pieces ? frac(j + 0.5) : -1;
        const open = tm >= 0 && (pieces === 1 || !crosses(a[0] + (b[0] - a[0]) * tm, a[1] + (b[1] - a[1]) * tm));
        if (open && from < 0) from = j;
        if (!open && from >= 0) {
          pushSpan(i, frac(from), frac(j));
          from = -1;
        }
      }
      if (from >= 0) pushSpan(i, frac(from), s1);
    }
  }
  close();
  return runs;
}

// The line without repeated points.
const cleaned = (points: readonly Point2[]): Point2[] =>
  points.filter((p, i) => i === 0 || p[0] !== points[i - 1]![0] || p[1] !== points[i - 1]![1]);

/** A carriageway with its bridge deck, cycle lanes, sidewalks and kerbs; a pedestrian street leaves the squares it
 *  crosses as they are. */
function carriageway(sink: GroundSink, detail: DetailIndex, way: MapWay, coverAt: CoverAt, palette: GroundPalette,
  map?: CityMap, adj?: WayAdjustment): void {
  const wayIndex = detail.map.ways.indexOf(way);
  const profile = wayProfile(way, detail.map.city), look = resolvedWayLook(wayIndex, way.kind, palette, streetIndex(detail.map.city)?.waySurfaces), { half, y } = profile;
  const approaches = way.kind === "service" && doralDrawing(detail.map.city)?.lagoonRoad(sink, way.points, half, y, look.color);
  if (approaches) {
    for (const points of approaches) carriageway(sink, detail, { ...way, points }, coverAt, palette, map);
    return;
  }
  const drawn = drawnPoints(detail.map.ways, way), line = way.kind === "pedestrian" ? lineOf(drawn).points : [...drawn];
  if (line.length < 2) return;
  const bridge = !!(way.flags & WAY_BRIDGE);
  if (way.name && way.name === cityStreetscape(detail.map.city)?.paintedStreet) {
    ribbon(sink, carriageLayer(way), line, Math.max(half, 1.94), 0, y, look, undefined, map, bridge);
    return;
  }
  const open = pavesAt(way, coverAt);
  const baseLine = map?.hasTerrain ? subdivideLine(line, 6) : line;
  const tapered = taperedLine(baseLine, half, adj);
  if (bridge) {
    if (tapered) {
      const deckExtra = Math.max(0, deckWidth(way) / 2 - half);
      variableRibbon(sink, Layer.minor, tapered.points, tapered.halfs, (h) => h + deckExtra, () => 0, BRIDGE_Y + 0.002, palette.deck, undefined, map, true);
    } else {
      ribbon(sink, Layer.minor, line, deckWidth(way) / 2, 0, BRIDGE_Y + 0.002, palette.deck, undefined, map, true);
    }
  }
  if (tapered) {
    variableRibbon(sink, carriageLayer(way), tapered.points, tapered.halfs, (h) => h, () => 0, y, look, open, map, bridge);
  } else {
    ribbon(sink, carriageLayer(way), line, half, 0, y, look, open, map, bridge);
  }
  if (profile.cycle) {
    const cyclePts = tapered ? tapered.points : lineOf(line).points;
    const cycleHalfs = tapered?.halfs ?? cyclePts.map(() => half);
    for (const side of [1, -1]) {
      const keepCycle = (a: Point2, b: Point2): boolean => {
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
        const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        if (!detail.meetsNear(mx, mz, len / 2 + half + 2)) return true;
        const cx = mx - (dz / len) * side * (half - profile.cycle / 2);
        const cz = mz + (dx / len) * side * (half - profile.cycle / 2);
        if (!detail.meetsNear(cx, cz, half + 3.5)) return true;
        const hit = detail.nearestRoad(cx, cz, 4);
        if (!hit || detail.ways[hit.line] === way) return true;
        const align = Math.abs(hit.along[0] * (dx / len) + hit.along[1] * (dz / len));
        return align > 0.85 || hit.distance >= wayProfile(detail.ways[hit.line]!).half - 0.04;
      };
      const widthAt = (h: number): number => (tapered ? Math.min(profile.cycle, h * 0.45) : profile.cycle) / 2;
      const offsetAt = (h: number): number => side * (h - widthAt(h));
      // The lane ends at the mouth of each junction it runs into.
      for (const run of outsideCores(detail.junctionCores, cyclePts, cycleHalfs, [(h) => offsetAt(h) - widthAt(h), (h) => offsetAt(h) + widthAt(h)]))
        variableRibbon(sink, Layer.lane, run.points, run.halfs, widthAt, offsetAt, y, palette.cycle, keepCycle, map, bridge);
    }
  }
  [1, -1].forEach((side, n) => {
    if (!profile.kerbs[n]) {
      // A lane through a gate has a flush kerb where its paving ends at the pier.
      if (way.kind === "service" && palette.gateKerbs) {
        const points = tapered?.points ?? baseLine, halfs = tapered?.halfs ?? points.map(() => half);
        variableRibbon(sink, Layer.kerb, points, halfs, () => KERB_WIDTH * 0.925, (h) => side * (h + KERB_WIDTH * 0.925), y, palette.kerb, open, map, bridge);
      }
      return;
    }
    // Sidewalks the map does not give are left out where they would stand over a canal's quay.
    const keep = (a: Point2, b: Point2): boolean => {
      if (!open(a, b)) return false;
      if (profile.mapped) return true;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, reach = side * (half + SIDEWALK_WIDTH);
      const x = (a[0] + b[0]) / 2 - (dz / length) * reach, z = (a[1] + b[1]) / 2 + (dx / length) * reach;
      return !detail.nearQuay(x, z, 0.9);
    };
    const walkY = palette.raisedSidewalks ? SIDEWALK_Y + RAISED_SIDEWALK_LIFT : SIDEWALK_Y;
    const kerbW = palette.raisedSidewalks ? KERB_WIDTH * RAISED_KERB_SCALE : KERB_WIDTH;
    const kerbY = walkY + (palette.raisedSidewalks ? RAISED_KERB_EXTRA : 0);
    // A raised crepido can cover the basalt even when the carriageway draws last.
    // End the walk only at kerbed returns and crossing carriageways, matching kerbFaces and ancientKerbs.
    const trim = !bridge && palette.raisedSidewalks && palette.clinker.cartGauge;
    if (tapered || trim) {
      const points = tapered?.points ?? baseLine, halfs = tapered?.halfs ?? points.map(() => half);
      const wayIndex = detail.ways.indexOf(way);
      const runs = trim ? raisedSidewalkRuns(detail, wayIndex, points, halfs, side, half) : [{ points, halfs }];
      // Where the street narrows the sidewalk widens, so its outer edge keeps to the building line.
      const outer = (h: number): number => Math.max(h, half) + SIDEWALK_WIDTH;
      for (const run of runs) {
        variableRibbon(sink, Layer.sidewalk, run.points, run.halfs, (h) => (outer(h) - h) / 2, (h) => side * (outer(h) + h) / 2, walkY, palette.sidewalk, keep, map, bridge);
        variableRibbon(sink, Layer.kerb, run.points, run.halfs, () => kerbW / 2, (h) => side * (h + kerbW / 2), kerbY, palette.kerb, keep, map, bridge);
      }
    } else {
      ribbon(sink, Layer.sidewalk, line, SIDEWALK_WIDTH / 2, side * (half + SIDEWALK_WIDTH / 2), walkY, palette.sidewalk, keep, map, bridge);
      ribbon(sink, Layer.kerb, line, kerbW / 2, side * (half + kerbW / 2), kerbY, palette.kerb, keep, map, bridge);
    }
  });
}

// A footpath, flight of steps or cycle track; footpaths through a park are gravel, across a square nothing.
function path(sink: GroundSink, way: MapWay, coverAt: CoverAt, palette: GroundPalette, map?: CityMap): void {
  const bridge = !!(way.flags & WAY_BRIDGE);
  const profile = wayProfile(way), y = bridge ? profile.y : SIDEWALK_Y - 0.0005;
  if (bridge && way.bridge) {
    ribbon(sink, Layer.path, way.points, deckWidth(way) / 2, 0, BRIDGE_Y + 0.002, palette.deck);
  }
  if (way.kind !== "footway") {
    const surface = way.bridge?.surface;
    const look = surface === "paving_stones" ? palette.clinker : surface === "wood" ? palette.cover.pier : pathLook(palette)[way.kind]!;
    ribbon(sink, Layer.path, cleaned(way.points), profile.half, 0, y, look, undefined, map, bridge);
    return;
  }
  const { points } = lineOf(way.points), under = (a: Point2, b: Point2): CoverKind | undefined => coverAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)?.kind;
  ribbon(sink, Layer.path, points, profile.half, 0, y, palette.footway, (a, b) => { const kind = under(a, b); return !kind || (!PARK.has(kind) && !OPEN.has(kind)); }, map, bridge);
  ribbon(sink, Layer.path, points, profile.half, 0, y, palette.parkPath, (a, b) => { const kind = under(a, b); return !!kind && PARK.has(kind); }, map, bridge);
}

/** The ways a ground tile owns. */
export function drawGroundWays(sink: GroundSink, detail: DetailIndex, ways: readonly MapWay[], coverAt: CoverAt,
  palette: GroundPalette = AMSTERDAM_GROUND, map?: CityMap): void {
  finishSteps(drawGroundWaysInSteps(sink, detail, ways, coverAt, palette, map));
}

/** The same, yielding every few ways so dense terrain tiles never stall a frame. */
export function* drawGroundWaysInSteps(sink: GroundSink, detail: DetailIndex, ways: readonly MapWay[], coverAt: CoverAt,
  palette: GroundPalette = AMSTERDAM_GROUND, map?: CityMap): WorkSteps<void> {
  const cars = carriageLook(palette), paths = pathLook(palette);
  const { mergeTaperRatio } = cityRoadNorms(map?.city);
  const adjustments = wayAdjustmentsOf(map?.ways ?? ways, mergeTaperRatio);
  let drawn = 0;
  for (const way of ways) {
    if (way.flags & WAY_TUNNEL || way.points.length < 2) continue;
    if (cars[way.kind]) carriageway(sink, detail, way, coverAt, palette, map, adjustments.get(way));
    else if (paths[way.kind]) path(sink, way, coverAt, palette, map);
    if (++drawn % 8 === 0) yield;
  }
}

/** The inner kerb-to-kerb fillets and rounded outer corners of the junctions a ground tile owns. */
export function drawJunctions(sink: GroundSink, detail: DetailIndex, junctions: readonly Junction[],
  palette: GroundPalette = AMSTERDAM_GROUND, map?: CityMap): void {
  finishSteps(drawSmoothJunctions(sink, detail, junctions, palette, map));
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
