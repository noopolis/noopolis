// The light of an authored station hall (Detailed look only): milky daylight on the trains in it, and its lamps on trains and people after dusk.
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { TrafficInstance } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BIR_HAKEIM_PLAN } from "../layout/paris-bir-hakeim-plan.ts";
import { worldToBirHakeimLocal } from "../layout/paris-bir-hakeim-track.ts";
import { hallOpen } from "../three/station-place-glb.ts";
import { lightStations } from "../three/berlin-station-models.ts";
import { birHakeimHall, type BirHakeimFrame } from "../three/station-place-paris.ts";
import { clearStationScreenCaches } from "../three/station-screens-kit.ts";

export { hallOpen };

// The room light flag of a body indoors (traffic-models.ts), and the levels of rails and riders from the platform.
const INDOORS = 4, LOW_M = -1, HIGH_M = 1.5, ROOF_M = 7;

function inHall(hall: BirHakeimFrame, item: TrafficInstance, low: number, high: number): boolean {
  const h = ((item.at[1] ?? 0) - hall.platY) * CITY_UNIT;
  if (h < low || h > high) return false;
  const [s, t] = worldToBirHakeimLocal(hall, item.at[0]!, item.at[2]!);
  return Math.abs(s) < BIR_HAKEIM_PLAN.half && Math.abs(t) < BIR_HAKEIM_PLAN.wall;
}

/** Skips live station boards and clears cached board meshes when resting at automatic whole-city overview. */
export function overviewBoards(overview: boolean, build: () => TrafficInstance[]): TrafficInstance[] {
  if (overview) { clearStationScreenCaches(); return []; }
  return build();
}

/** The live boards to draw: those in the hall come and go with it. */
export function hallBoards(boards: TrafficInstance[], map: CityMap | undefined, camera: Pick<SceneCamera, "center" | "w" | "perspective">): TrafficInstance[] {
  const hall = birHakeimHall(map);
  return !hall || hallOpen(map, camera) ? boards : boards.filter((board) => !inHall(hall, board, LOW_M, ROOF_M));
}

/** Trains in the hall stand in its own light at any hour: no hard sun reaches them under the milky roof. People join once the night `glow` has begun. */
export function lightHall(items: TrafficInstance[], map: CityMap | undefined, glow: number): TrafficInstance[] {
  const hall = birHakeimHall(map);
  if (!hall) return items;
  for (const item of items) {
    if (glow <= 0 && item.mode === "walk") continue;
    if (inHall(hall, item, LOW_M, HIGH_M)) item.roomLight = (item.roomLight ?? 0) | INDOORS;
  }
  return items;
}

/** The same for every authored hall of a city. */
export const lightHalls = (items: TrafficInstance[], map: CityMap | undefined, glow: number): TrafficInstance[] =>
  lightStations(lightHall(items, map, glow), map, glow);
