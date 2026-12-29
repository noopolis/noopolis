// The house of a closed bowl (the Colosseum) as walkers: who sits, climbs a stair or stands in an arch at this minute.
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { atTheShow } from "../layout/rome-show-hours.ts";
import type { BleacherSeat } from "../layout/street-scene.ts";
export { colosseumStands } from "./colosseum.ts";
import { shellHidesFrom } from "./venue-shell-cull.ts";

/** Hands out each spectator in view. `closed`: the wall round the bowl hides its house from outside. Without a minute the house is full. */
export function bowlSpectators(bowl: readonly BleacherSeat[], camera: SceneCamera, closed: boolean, minute: number | undefined,
  emit: (seat: BleacherSeat, index: number, sitting: boolean) => void): void {
  for (let i = 0; i < bowl.length; i++) {
    const seat = bowl[i]!, { kind, shell } = seat;
    if (kind !== "seat" && kind !== "stair" && kind !== "gate" || minute !== undefined && !atTheShow(i, minute)) continue;
    if (closed && shell && shellHidesFrom(shell, camera, seat.x, seat.y, seat.z)) continue;
    emit(seat, i, kind === "seat");
  }
}
