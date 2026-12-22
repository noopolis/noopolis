// The light of an authored station hall (Detailed look only): milky daylight on the trains in it, and its lamps on trains and people after dusk.
import type { TrafficInstance } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BIR_HAKEIM_PLAN } from "../layout/paris-bir-hakeim-plan.ts";
import { worldToBirHakeimLocal } from "../layout/paris-bir-hakeim-track.ts";
import { birHakeimHall } from "../three/station-place-paris.ts";

// The room light flag of a body indoors (traffic-models.ts), and the levels of rails and riders from the platform.
const INDOORS = 4, LOW_M = -1, HIGH_M = 1.5;

/** Trains in the hall stand in its own light at any hour: no hard sun reaches them under the milky roof. People join once the night `glow` has begun. */
export function lightHall(items: TrafficInstance[], map: CityMap | undefined, glow: number): TrafficInstance[] {
  const hall = birHakeimHall(map);
  if (!hall) return items;
  for (const item of items) {
    if (glow <= 0 && item.mode === "walk") continue;
    const h = ((item.at[1] ?? 0) - hall.platY) * CITY_UNIT;
    if (h < LOW_M || h > HIGH_M) continue;
    const [s, t] = worldToBirHakeimLocal(hall, item.at[0]!, item.at[2]!);
    if (Math.abs(s) < BIR_HAKEIM_PLAN.half && Math.abs(t) < BIR_HAKEIM_PLAN.wall) item.roomLight = (item.roomLight ?? 0) | INDOORS;
  }
  return items;
}
