// Where a city's surveyed streets join the backdrop: in the detailed look a detail tile waits for its survey file and
// for the code that draws it, both loaded on first need, then draws the surveyed ground over the map's own. Every
// other look and city runs none of it.
import { renderLook } from "../../../core/index.ts";
import { hideableOwners, type CityMesh } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { ShiftField } from "../layout/city-survey-shift.ts";
import type { CitySurveyIndex, CitySurveyTile } from "../layout/city-map-survey.ts";

type Drawing = typeof import("./city-survey-draw.ts");
type Tiles = typeof import("../layout/city-survey-tiles.ts");
const SURVEYED: ReadonlySet<string> = new Set(["berlin"]);
let drawing: Drawing | undefined, tiles: Tiles | undefined, loading: Promise<void> | undefined, lost = false;

const wanted = (city: string): boolean => SURVEYED.has(city) && renderLook() === "detailed";

const code = (): Promise<[Drawing, Tiles]> => Promise.all([import("./city-survey-draw.ts"), import("../layout/city-survey-tiles.ts")]);

/** Loads the code that draws a survey, with a second try. Without it the tiles draw the map's own streets. */
export const loadSurveyDrawing = (): Promise<void> =>
  loading ??= code().catch(code).then(async ([draw, files]) => {
    await draw.loadParkedVehicles();
    [drawing, tiles] = [draw, files];
  }).catch((error: unknown) => {
    lost = true;
    console.warn("The surveyed streets are left out:", error);
  });

/** True while a detail tile's survey, or the code drawing it, is on its way. */
export function surveyPending(city: string, column: number, row: number, far = false): boolean {
  if (!wanted(city) || lost) return false;
  if (!tiles) { void loadSurveyDrawing(); return true; }
  return tiles.requestSurveyTile(city, column, row, far);
}

/** A detail tile's survey and the code drawing it, once both are in. */
export function surveyed(city: string, column: number, row: number, far = false): { drawing: Drawing; tile: CitySurveyTile } | undefined {
  const tile = wanted(city) ? tiles?.surveyTile(city, column, row, far) : undefined;
  return tile && drawing && { drawing, tile };
}

/** Every tile of a city whose survey is in, by its key. */
export const surveyedTiles = (city: string): Iterable<readonly [string, CitySurveyTile]> => wanted(city) && drawing && tiles ? tiles.surveyTilesIn(city) : [];

const step: [number, number] = [0, 0];
/** How far beside a simulated point its walker, tram or car draws; read it before the next call. */
export function surveyStep(city: string, field: ShiftField, x: number, z: number): readonly [number, number] {
  step[0] = step[1] = 0;
  if (tiles && wanted(city)) tiles.surveyShift(city, field, x, z, step);
  return step;
}

/** The survey's tile at a point, if it is in; and in `out` how far beside a simulated point its walkers draw. */
export function surveyGround(city: string, x: number, z: number, out?: [number, number]): CitySurveyTile | undefined {
  if (out) out[0] = out[1] = 0;
  return tiles && wanted(city) ? tiles.surveyAt(city, x, z, out) : undefined;
}

export const surveyChanges = (): number => tiles?.surveyChanges() ?? 0;

/** Where the trees stand that the map alone has in a real lane, once the survey is in; null for one left out. */
export const surveyedTrees = (city: string): CitySurveyIndex["trees"] | undefined => wanted(city) ? tiles?.surveyTrees(city) : undefined;

/** The trees of yards and parks the map does not have, once the survey is in. */
export const surveyedYardTrees = (city: string): CitySurveyIndex["yardTrees"] | undefined => wanted(city) ? tiles?.surveyYardTrees(city) : undefined;
export const isSurveyed = (city: string): boolean => SURVEYED.has(city);

/** Releases survey tiles idle for `idleMs` when the camera rests at overview. */
export const sweepSurvey = (idleMs = 12_000): number => tiles?.sweepSurveyTiles(idleMs) ?? 0;

/** Releases cached survey data for departed cities when switching cities. */
export const releaseSurvey = (keepCity?: string): void => { tiles?.releaseSurveyCity(keepCity); };

/** What the ground's shader adds for surveyed paving, once a survey draws. */
export const surveyGroundPatch = (city: string): ((source: string) => string) | undefined => wanted(city) ? drawing?.surveyGround : undefined;

/** What a scene's own mesh leaves out: `shut` and, where a survey is in, the stops its tiles draw on the real pavement. */
export function withoutSurveyedStops(city: string | undefined, mesh: CityMesh, shut: ReadonlySet<string> | undefined): ReadonlySet<string> | undefined {
  const stops = city !== undefined && wanted(city) ? tiles?.surveyStops(city) : undefined;
  if (!stops?.size) return shut;
  const [first = ""] = stops;
  if (!mesh.figures.has(first)) hideableOwners(mesh, stops);
  return shut?.size ? new Set([...shut, ...stops]) : stops;
}

// Real asphalt is far darker than the map's pale paving, and the eye adaptation would lift houses, trees and sky by a
// quarter for it. Counting the camera this many metres higher weakens the adaptation (auto-exposure.ts) until they
// look as they do over that paving.
const METER_LIFT = 22;
/** The ground height the eye adaptation of a camera reckons with. */
export const meteredGround = (city: string | undefined, groundY: number): number =>
  city !== undefined && drawing && wanted(city) ? groundY - METER_LIFT / CITY_UNIT : groundY;
