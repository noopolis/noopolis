// The lamps of an authored station hall on whoever stands in it and on the trains beside them, after dusk (Detailed look only).
import type { TrafficInstance } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BIR_HAKEIM_PLAN } from "../layout/paris-bir-hakeim-plan.ts";
import { worldToBirHakeimLocal } from "../layout/paris-bir-hakeim-track.ts";
import { birHakeimHall } from "../three/station-place-paris.ts";

// The room light flag of a body indoors (traffic-models.ts), and the levels of rails and riders from the platform.
const INDOORS = 4, LOW_M = -1, HIGH_M = 1.5;

/** Lights the people and trains inside the hall by its lamps once the night `glow` has begun. */
export function lightHall(items: TrafficInstance[], map: CityMap | undefined, glow: number): TrafficInstance[] {
  const hall = glow > 0 ? birHakeimHall(map) : null;
  if (!hall) return items;
  for (const item of items) {
    const h = ((item.at[1] ?? 0) - hall.platY) * CITY_UNIT;
    if (h < LOW_M || h > HIGH_M) continue;
    const [s, t] = worldToBirHakeimLocal(hall, item.at[0]!, item.at[2]!);
    if (Math.abs(s) < BIR_HAKEIM_PLAN.half && Math.abs(t) < BIR_HAKEIM_PLAN.wall) item.roomLight = (item.roomLight ?? 0) | INDOORS;
  }
  return items;
}
