// The surveyed streets of one detail tile (city-map-survey.ts): the paving, kerb stones, tree pits, covers, road paint
// and grooved tram rails as ground layers over the map's own, the kerbs' faces and what stands on the pavement as
// solids. What the map alone would draw there (kerb faces, lane paint, furniture, tram masts) is left out.
import { isTramTrack } from "../layout/city-rail-drawn.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { WAY_Y } from "../layout/city-map-levels.ts";
import type { CitySurveyTile, SurveyArea, SurveyMaterial } from "../layout/city-map-survey.ts";
import type { MapBox } from "../layout/city-map-data.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { rgb, triangulate, type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import type { DetailIndex, Owned, TileItems } from "./city-detail-index.ts";
import { edgeFace, jitter, lerp2, seedAt } from "./city-detail-parts.ts";
import { SIDEWALK_Y } from "./city-detail-streets.ts";
import { HALF_GAUGE, TRAM_WIRE } from "./city-detail-rails.ts";
import { Layer } from "./city-ground-layers.ts";
import { underStone } from "./berlin-stone-models.ts";
import { roadBond, SettRoad } from "./berlin-setts.ts";
import { SurveySurface, surveyGround } from "./city-survey-paving.ts";
import { drawCycleField } from "./city-survey-fields.ts";
import { drawSurveyObjects } from "./city-survey-objects.ts";
import { loadParkedVehicles } from "./city-survey-vehicles.ts";
import { drawTramWires, trackRuns } from "./city-survey-wires.ts";

export { loadParkedVehicles, surveyGround };

const metres = (m: number): number => m / CITY_UNIT;
// The survey's layers lie over all of the map's, so its ground covers theirs whatever their heights.
const { surveyFar: FROM_AFAR, surveyPaving: PAVING, surveyKerb: KERB, surveySetIn: SET_IN, surveyPaint: PAINT, surveyRail: RAIL } = Layer;

const ROAD_LEVEL = WAY_Y + .0066, KERB_WIDTH = metres(.3), GUTTER = metres(.38);
interface Finish { color: Rgb; surface: number }
const finish = (hex: string, surface: number): Finish => ({ color: rgb(hex), surface });
// Colours as the city's orthophoto and street photographs show each material under an even sky.
const FINISH: Record<SurveyMaterial, Finish> = {
  asphalt: finish("#403f3d", SurveySurface.asphalt), concrete: finish("#716f6a", SurveySurface.concrete), mosaic: finish("#6d6a65", SurveySurface.mosaic),
  "small-sett": finish("#64615c", SurveySurface.smallSett), "large-sett": finish("#5e5b58", SurveySurface.largeSett),
  pavers: finish("#64615c", SurveySurface.pavers), slabs: finish("#6f6c65", SurveySurface.slabs), "stone-slabs": finish("#6a6661", SurveySurface.stoneSlabs),
  "granite-slabs": finish("#6a6661", SurveySurface.stoneSlabs), "large-slabs": finish("#6e6b65", SurveySurface.concrete),
  gravel: finish("#a3987f", 5), sand: finish("#9a8c70", 5), green: finish("#5d7f46", 2), mixed: finish("#6d6a65", SurveySurface.smallSett), soil: finish("#5b4c3b", 15),
};
// Pavement asphalt is finer and paler than the road's, and tram tracks lie in a darker strip of it.
const WALK_ASPHALT = finish("#504e4b", SurveySurface.asphalt), TRACK_ASPHALT = finish("#3f3e3c", SurveySurface.asphalt);
// The great squares' stone is paler than a pavement's: in the orthophoto 1.6 (slabs) and 1.25 times as bright as asphalt.
const SQUARES: Partial<Record<SurveyMaterial, Finish>> = {
  "stone-slabs": finish("#8f8a83", SurveySurface.stoneSlabs), "granite-slabs": finish("#8f8a83", SurveySurface.stoneSlabs), "small-sett": finish("#787470", SurveySurface.smallSett),
};
const KERB_STONE = finish("#6f6c67", SurveySurface.kerb), KERB_FACE = rgb("#5e5b57"), PIT = finish("#5b4c3b", 15), PIT_EDGE = finish("#6f6c65", SurveySurface.kerb);
const KERB_WORN = finish("#7c7974", SurveySurface.kerb);
const WHITE = finish("#c9c7c0", SurveySurface.paint);
// The coats of cycle lanes, as worn as the lines on them.
const COATS = { red: finish("#6b3433", SurveySurface.paint), green: finish("#385c4e", SurveySurface.paint) };
// A grooved rail from its outer edge in, as metres past half the gauge and width: a bright edge, the dull flank of the
// head, its polished crown, the groove and the lip.
const steel = (hex: string): Finish => finish(hex, SurveySurface.rail);
const RAIL_PARTS: readonly (readonly [offset: number, width: number, look: Finish])[] = [
  [.046, .006, steel("#a5a6a5")], [.032, .022, steel("#55575a")], [.013, .016, steel("#918880")], [-.005, .02, steel("#eceae6")],
  [-.033, .036, steel("#201f1d")], [-.054, .006, steel("#a5a6a5")]];

const paved = (surface: number, angle: number): number => {
  const turn = ((angle % Math.PI) + Math.PI) % Math.PI / Math.PI;
  return surface + Math.min(.999, turn);
};
// Granite under open sky: pale and worn in the passage, dark on the two diagonal carriageways.
const ROAD_STONE: Record<number, Finish> = {
  [SettRoad.across]: finish("#555350", SettRoad.across),
  [SettRoad.long]: finish("#555350", SettRoad.long),
  [SettRoad.short]: finish("#555350", SettRoad.short),
  [SettRoad.diagonal]: finish("#3b3836", SettRoad.diagonal),
  [SettRoad.cube]: finish("#2b2d2d", SettRoad.cube),
  [SettRoad.arch]: finish("#696965", SettRoad.arch),
};

function lookOf(area: SurveyArea): Finish & { angle?: number } {
  const { material, use } = area;
  if (material === "asphalt") return use === "tram" ? TRACK_ASPHALT : use === "road" || use === "parking" || use === "cycle" ? FINISH.asphalt : WALK_ASPHALT;
  if ((use === "road" || use === "parking") && (material === "large-sett" || material === "small-sett")) {
    const { bond, angle } = roadBond(area);
    return { ...ROAD_STONE[bond]!, angle };
  }
  return use === "square" && SQUARES[material] || FINISH[material];
}
const driven = ({ use }: SurveyArea): boolean => use === "road" || use === "parking" || use === "tram";

/** Finds the surveyed area under a point of the tile: the uppermost, as a later one lies over those before it. */
export function coverOf(tile: CitySurveyTile): (x: number, z: number) => SurveyArea | undefined {
  const boxes = tile.areas.map(({ rings: [outer = []] }): MapBox => [Math.min(...outer.map((p) => p[0])), Math.max(...outer.map((p) => p[0])),
    Math.min(...outer.map((p) => p[1])), Math.max(...outer.map((p) => p[1]))]);
  return (x, z) => tile.areas.findLast(({ rings }, i) => {
    const [l, r, n, f] = boxes[i]!;
    return x >= l && x <= r && z >= n && z <= f && pointInRing([x, z], rings[0]!) && !rings.slice(1).some((hole) => pointInRing([x, z], hole));
  });
}

/** The map's parts of a tile the survey does not draw itself. */
export function restOf(index: DetailIndex, items: TileItems, tile: CitySurveyTile): TileItems {
  const cover = coverOf(tile), clear = (owned: readonly Owned[], lines: readonly { points: readonly Point2[] }[], drawn: (line: number) => boolean): Owned[] =>
    owned.map(({ line, segments }) => ({ line, segments: segments.filter((i) => {
      const { points } = lines[line]!, at = lerp2(points[i]!, points[i + 1]!, .5);
      return !(drawn(line) ? cover(...at) : underStone(index.map.city, at));
    }) })).filter(({ segments }) => segments.length);
  return { ...items, ways: clear(items.ways, index.wayLines, () => true), barriers: clear(items.barriers, index.barrierLines, (n) => index.barriers[n]!.kind === "kerb"), furniture: [],
    rails: items.rails.filter(({ line }) => !isTramTrack(index.rails[line]!)) };
}

function strip(ground: GroundSink, layer: number, left: readonly Point2[], right: readonly Point2[], y: number, { color, surface }: Finish): void {
  for (let i = 0; i + 1 < left.length; i++) {
    const a = left[i]!, b = left[i + 1]!, c = right[i + 1]!, d = right[i]!;
    ground.quad(layer, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]], color, paved(surface, Math.atan2(b[1] - a[1], b[0] - a[0])));
  }
}

// The dust and leaves along a kerb: the road's own paving, browner toward the stone (the paving strews leaves by it).
function gutter(ground: GroundSink, cover: (x: number, z: number) => SurveyArea | undefined, inner: readonly Point2[], outer: readonly Point2[]): void {
  for (let i = 0; i + 1 < inner.length; i++) {
    const a = inner[i]!, b = inner[i + 1]!, c = outer[i + 1]!, d = outer[i]!, [x, z] = lerp2(c, d, .5), area = cover(x, z);
    if (!area || !driven(area)) continue;
    const { color, surface, angle = area.angle } = lookOf(area), code = paved(surface, angle), dark: Rgb = [color[0] * .8 + .055, color[1] * .8 + .034, color[2] * .8 + .006];
    const at = (p: Point2, tone: Rgb): void => ground.vertex(KERB, p[0], ROAD_LEVEL, p[1], tone, code);
    at(a, dark); at(b, dark); at(c, color);
    at(a, dark); at(c, color); at(d, color);
  }
}

function kerbs(sink: BackdropSink, ground: GroundSink, tile: CitySurveyTile): void {
  const cover = coverOf(tile);
  for (const { rise, line } of tile.kerbs) {
    const [back, front] = ribbonEdges(line, KERB_WIDTH / 2, KERB_WIDTH / 2), [, far] = ribbonEdges(line, GUTTER / 2, -GUTTER / 2);
    const [edge] = ribbonEdges(line, metres(.015), metres(.015));
    strip(ground, KERB, edge, front, SIDEWALK_Y, KERB_WORN);
    strip(ground, KERB, back, edge, SIDEWALK_Y, KERB_STONE);
    if (rise === 3) continue;
    gutter(ground, cover, front, far);
    const top = rise === 1 ? SIDEWALK_Y : ROAD_LEVEL + (SIDEWALK_Y - ROAD_LEVEL) * .4;
    for (let i = 0; i + 1 < front.length; i++) edgeFace(sink, front, i, ROAD_LEVEL - .004, top, KERB_FACE);
  }
}

function pits(ground: GroundSink, tile: CitySurveyTile): void {
  for (const ring of tile.pits) {
    const [x, z] = ring[0]!, soil = jitter(PIT.color, seedAt(x, z, 3), .12);
    ground.polygon(SET_IN, [ring], SIDEWALK_Y, soil, PIT.surface);
    const [out, in1] = ribbonEdges(ring, metres(.05), 0, true);
    strip(ground, SET_IN, out, in1, SIDEWALK_Y, PIT_EDGE);
  }
}

// Grooved rails lying flush in the street.
function rails(ground: GroundSink, index: DetailIndex, items: TileItems, tile: CitySurveyTile): void {
  for (const { line, segments } of items.rails) {
    if (!isTramTrack(index.rails[line]!)) continue;
    const runs = trackRuns(tile, index.railLines[line]!.points, segments), y = ROAD_LEVEL + .001;
    for (const points of runs) for (const side of [1, -1]) for (const [offset, width, look] of RAIL_PARTS) {
      const [left, right] = ribbonEdges(points, metres(width / 2), side * (HALF_GAUGE + metres(offset)));
      strip(ground, RAIL, left, right, y, look);
    }
  }
}

function pave(ground: GroundSink, layer: number, area: SurveyArea): void {
  const { color, surface, angle = area.angle } = lookOf(area), y = driven(area) ? ROAD_LEVEL : SIDEWALK_Y, code = paved(surface, angle);
  for (const [a, b, c] of triangulate(area.rings)) ground.triangle(layer, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], color, code);
}

// Lines come after the coats they lie on: of one layer's pieces the later wins.
function coats(ground: GroundSink, layer: number, tile: CitySurveyTile): void {
  for (const { green, ring } of tile.coats) ground.polygon(layer, [ring], ROAD_LEVEL + .001, COATS[green ? "green" : "red"].color, paved(SurveySurface.paint, 0));
}
function marks(ground: GroundSink, layer: number, tile: CitySurveyTile): void {
  for (const ring of tile.marks) ground.polygon(layer, [ring], ROAD_LEVEL + .001, WHITE.color, paved(WHITE.surface, 0));
}

/** Draws a far tile's paving and widest paint, all in one layer under the detail tiles' own. */
export function drawSurveyFar(ground: GroundSink, tile: CitySurveyTile): void {
  for (const area of tile.areas) pave(ground, FROM_AFAR, area);
  coats(ground, FROM_AFAR, tile);
  marks(ground, FROM_AFAR, tile);
}

/** Draws a tile's survey. */
export function* drawSurvey(sink: BackdropSink, ground: GroundSink, index: DetailIndex, items: TileItems, tile: CitySurveyTile): Generator<void> {
  let done = 0;
  for (const area of tile.areas) {
    pave(ground, PAVING, area);
    if (++done % 40 === 0) yield;
  }
  yield;
  kerbs(sink, ground, tile);
  pits(ground, tile);
  coats(ground, PAINT, tile);
  for (const object of tile.objects) if (object.kind === "cycle-field") drawCycleField(ground, PAINT, ROAD_LEVEL + .001, object);
  marks(ground, PAINT, tile);
  rails(ground, index, items, tile);
  yield;
  drawTramWires(sink, index, items, tile, WAY_Y + TRAM_WIRE);
  drawSurveyObjects(sink, ground, SET_IN, tile);
}
