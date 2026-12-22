// Resolves lazily loaded Cycles-baked PBR station hall GLBs and platform dispatch (Detailed look only).
import type { LandmarkGlbDraw } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import {
  BIR_HAKEIM_HALL, birHakeimHall, birHakeimRailLine, drawParisBirHakeimStation, isParisBirHakeimPlatform,
} from "./station-place-paris.ts";

export { birHakeimRailLine };

const MAX_LOAD_UNITS = 260;

/** Draws a custom Detailed-look station platform when matched; returns true if handled. */
export function drawStationPlacePlatform(
  sink: BackdropSink, map: CityMap, cover: MapCover, elevPlatY: number | undefined,
): boolean {
  if (elevPlatY !== undefined && isParisBirHakeimPlatform(map, cover)) { drawParisBirHakeimStation(sink, map, cover); return true; }
  return false;
}

/** Returns active station hall GLB draws in Detailed look when the camera is within load range; zero bytes in Default/Pixel looks. */
export function stationPlaceGlbDraws(
  map: CityMap | null | undefined,
  camera: Pick<SceneCamera, "center" | "w" | "perspective">,
): readonly LandmarkGlbDraw[] {
  const f = birHakeimHall(map ?? undefined), eye = camera.perspective?.eye ?? camera.center;
  if (!f || Math.hypot((eye[0] ?? 0) - f.cx, (eye[2] ?? 0) - f.cz) > MAX_LOAD_UNITS) return [];
  return [{ id: BIR_HAKEIM_HALL, owner: "paris-bir-hakeim", at: [f.cx, f.platY, f.cz], yaw: f.yaw, scale: 1 / CITY_UNIT }];
}
