// Resolves lazily loaded Cycles-baked PBR station hall GLBs and platform dispatch (Detailed look only).
import { landmarkState, type LandmarkGlbDraw } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { RAILWAY_PLATFORM_Y } from "../layout/city-map-levels.ts";
import { drawAmsterdamStationPlatform } from "./amsterdam-station-platform.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import {
  BIR_HAKEIM_HALL, birHakeimHall, birHakeimRailLine, drawParisBirHakeimStation, isParisBirHakeimPlatform, type BirHakeimFrame,
} from "./station-place-paris.ts";

export { birHakeimRailLine };

type Eye = Pick<SceneCamera, "center" | "w" | "perspective">;

// How far off the hall itself is drawn, with its people and boards. From farther its closed far body stands (station-hall-far.ts).
const NEAR_UNITS = 260;

function isNear(f: BirHakeimFrame, camera: Eye): boolean {
  const eye = camera.perspective?.eye ?? camera.center;
  return Math.hypot((eye[0] ?? 0) - f.cx, (eye[2] ?? 0) - f.cz) <= NEAR_UNITS;
}

/** Whether the people and boards of the city's hall are drawn: with the hall itself, never beside its far body. */
export function hallOpen(map: CityMap | undefined, camera: Eye): boolean {
  const f = birHakeimHall(map);
  return !f || (isNear(f, camera) && landmarkState(BIR_HAKEIM_HALL) === "ready");
}

/** Draws a custom Detailed-look station platform when matched; returns true if handled. */
export function drawStationPlacePlatform(
  sink: BackdropSink, map: CityMap, cover: MapCover, elevPlatY: number | undefined,
): boolean {
  if (elevPlatY === undefined && drawAmsterdamStationPlatform(sink, map, cover, RAILWAY_PLATFORM_Y)) return true;
  if (elevPlatY !== undefined && isParisBirHakeimPlatform(map, cover)) { drawParisBirHakeimStation(sink, map, cover); return true; }
  return false;
}

/** Returns active station hall GLB draws in Detailed look when the camera is within load range; zero bytes in Default/Pixel looks. */
export function stationPlaceGlbDraws(map: CityMap | null | undefined, camera: Eye): readonly LandmarkGlbDraw[] {
  const f = birHakeimHall(map ?? undefined);
  if (!f || !isNear(f, camera)) return [];
  return [{ id: BIR_HAKEIM_HALL, owner: "paris-bir-hakeim", at: [f.cx, f.platY, f.cz], yaw: f.yaw, scale: 1 / CITY_UNIT }];
}
