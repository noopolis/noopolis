// Resolves lazily loaded Cycles-baked PBR station place GLBs and platform dispatch for Part 4 stations.
import type { LandmarkGlbDraw } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import { drawAmsterdamCentraalPlatform, isAmsterdamCentraalPlatform } from "./station-place-amsterdam.ts";
import {
  drawParisBirHakeimStation, insideParisBirHakeimCanopy, isParisBirHakeimPlatform, parisBirHakeimFrameForTest,
} from "./station-place-paris.ts";

const MAX_LOAD_UNITS = 260;

/** True when a map point falls inside any Part 4 Cycles-baked station hall (suppresses flat rail geometry). */
export function insideStationPlaceCanopy(map: CityMap, x: number, z: number): boolean {
  return insideParisBirHakeimCanopy(map, x, z);
}

/** Draws a Part 4 custom station platform when matched; returns true if handled. */
export function drawStationPlacePlatform(
  sink: BackdropSink, map: CityMap, cover: MapCover, elevPlatY: number | undefined, y: number,
): boolean {
  if (elevPlatY !== undefined && isParisBirHakeimPlatform(map, cover)) { drawParisBirHakeimStation(sink, map, cover); return true; }
  if (elevPlatY === undefined && isAmsterdamCentraalPlatform(map, cover)) { drawAmsterdamCentraalPlatform(sink, map, cover, y); return true; }
  return false;
}

/** Returns active station place GLB draws for the current city when the camera is within load range. */
export function stationPlaceGlbDraws(
  map: CityMap | null | undefined,
  camera: Pick<SceneCamera, "center" | "w" | "perspective">,
): readonly LandmarkGlbDraw[] {
  if (!map) return [];
  const eye = camera.perspective?.eye ?? camera.center;
  if (map.city === "paris") {
    const f = parisBirHakeimFrameForTest(map);
    if (!f) return [];
    const dist = Math.hypot((eye[0] ?? 0) - f.cx, (eye[2] ?? 0) - f.cz);
    if (dist > MAX_LOAD_UNITS) return [];
    return [{
      id: "paris-bir-hakeim-near",
      owner: "paris-bir-hakeim",
      at: [f.cx, f.platY, f.cz],
      yaw: f.yaw,
      scale: 1 / CITY_UNIT,
    }];
  }
  return [];
}
