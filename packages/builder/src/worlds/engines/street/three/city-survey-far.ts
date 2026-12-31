// The surveyed streets in the map views from farther away: one level of wide tiles over the map's own ground, in the same
// colours as the detail tiles, which draw over it nearby. Only surveyed cities have it, and only the detailed look draws it.
import type { TileLevel } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { FAR_TILES } from "../layout/city-map-survey.ts";
import { GroundSink } from "./city-backdrop-sink.ts";
import { TILE } from "./city-detail-index.ts";
import { LAYERS } from "./city-ground-layers.ts";
import { isSurveyed, surveyed, surveyPending } from "./city-survey.ts";

const SIZE = TILE * FAR_TILES;
/** The smallest scale (pixels a unit) the level still draws at. */
const FROM = .3;

/** The level, or none for a city without a survey. */
export function surveyFarLevels({ city, bounds: [left, right, near, far] }: Pick<CityMap, "city" | "bounds">): TileLevel[] {
  if (!isSurveyed(city)) return [];
  return [{
    district: true, size: SIZE, from: FROM, floor: GROUND_Y - .05, ceiling: GROUND_Y + .1,
    box: (column, row) => {
      const x = left + column * SIZE, z = near + row * SIZE;
      return x < right && z < far ? [x, Math.min(right, x + SIZE), z, Math.min(far, z + SIZE)] : null;
    },
    build(column, row) {
      const survey = surveyed(city, column, row, true), ground = new GroundSink(survey ? LAYERS : 1, 1 << 14);
      if (survey) survey.drawing.drawSurveyFar(ground, survey.tile);
      return { flats: new Float32Array(0), ...ground.result() };
    },
    pending: (column, row) => surveyPending(city, column, row, true),
  }];
}
