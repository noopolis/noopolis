// Where a city's surveyed streets join the backdrop: in the detailed look a detail tile waits for its survey file and
// for the code that draws it, both loaded on first need, then draws the surveyed ground over the map's own. Every
// other look and city runs none of it.
import { renderLook } from "../../../core/index.ts";
import type { ShiftField } from "../layout/city-survey-shift.ts";
import type { CitySurveyTile } from "../layout/city-map-survey.ts";

type Drawing = typeof import("./city-survey-draw.ts");
type Tiles = typeof import("../layout/city-survey-tiles.ts");
const SURVEYED: ReadonlySet<string> = new Set(["berlin"]);
let drawing: Drawing | undefined, tiles: Tiles | undefined, loading: Promise<void> | undefined;

const wanted = (city: string): boolean => SURVEYED.has(city) && renderLook() === "detailed";

/** Loads the code that draws a survey. */
export const loadSurveyDrawing = (): Promise<void> =>
  loading ??= Promise.all([import("./city-survey-draw.ts"), import("../layout/city-survey-tiles.ts")]).then(async ([draw, files]) => {
    await draw.loadParkedVehicles();
    [drawing, tiles] = [draw, files];
  });

/** True while a detail tile's survey, or the code drawing it, is on its way. */
export function surveyPending(city: string, column: number, row: number): boolean {
  if (!wanted(city)) return false;
  if (!tiles) { void loadSurveyDrawing(); return true; }
  return tiles.requestSurveyTile(city, column, row);
}

/** A detail tile's survey and the code drawing it, once both are in. */
export function surveyed(city: string, column: number, row: number): { drawing: Drawing; tile: CitySurveyTile } | undefined {
  const tile = wanted(city) ? tiles?.surveyTile(city, column, row) : undefined;
  return tile && drawing && { drawing, tile };
}

const step: [number, number] = [0, 0];
/** How far beside a simulated point its walker, tram or car draws; read it before the next call. */
export function surveyStep(city: string, field: ShiftField, x: number, z: number): readonly [number, number] {
  step[0] = step[1] = 0;
  if (tiles && wanted(city)) tiles.surveyShift(city, field, x, z, step);
  return step;
}

/** What the ground's shader adds for surveyed paving, once a survey draws. */
export const surveyGroundPatch = (city: string): ((source: string) => string) | undefined => wanted(city) ? drawing?.surveyGround : undefined;
