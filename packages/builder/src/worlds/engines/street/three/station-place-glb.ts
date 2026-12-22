// Resolves lazily loaded Cycles-baked PBR station hall GLBs and platform dispatch (Detailed look only).
import { renderLook, type RenderLook } from "../../../core/index.ts";
import type { LandmarkGlbDraw } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import {
  amsterdamCentraalFrameForTest, drawAmsterdamCentraalPlatform, insideAmsterdamCentraalHall, isAmsterdamCentraalPlatform,
} from "./station-place-amsterdam.ts";
import {
  drawParisBirHakeimStation, insideParisBirHakeimCanopy, isParisBirHakeimPlatform, parisBirHakeimFrameForTest,
} from "./station-place-paris.ts";

const MAX_LOAD_UNITS = 260;

/** True when a map point falls inside any Cycles-baked station hall in Detailed look (suppresses flat rail geometry). */
export function insideStationPlaceCanopy(map: CityMap, x: number, z: number): boolean {
  return insideParisBirHakeimCanopy(map, x, z) || insideAmsterdamCentraalHall(map, x, z);
}

/** Draws a custom Detailed-look station platform when matched; returns true if handled. */
export function drawStationPlacePlatform(
  sink: BackdropSink, map: CityMap, cover: MapCover, elevPlatY: number | undefined, y: number,
): boolean {
  if (renderLook() !== "detailed") return false;
  if (elevPlatY !== undefined && isParisBirHakeimPlatform(map, cover)) { drawParisBirHakeimStation(sink, map, cover); return true; }
  if (elevPlatY === undefined && isAmsterdamCentraalPlatform(map, cover)) { drawAmsterdamCentraalPlatform(sink, map, cover, y); return true; }
  return false;
}

/** Returns active station hall GLB draws in Detailed look when the camera is within load range; zero bytes in Default/Pixel looks. */
export function stationPlaceGlbDraws(
  map: CityMap | null | undefined,
  camera: Pick<SceneCamera, "center" | "w" | "perspective">,
  look: RenderLook = renderLook(),
): readonly LandmarkGlbDraw[] {
  if (!map || look !== "detailed") return [];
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
  if (map.city === "amsterdam") {
    const f = amsterdamCentraalFrameForTest(map);
    if (!f) return [];
    const dist = Math.hypot((eye[0] ?? 0) - f.cx, (eye[2] ?? 0) - f.cz);
    if (dist > MAX_LOAD_UNITS) return [];
    return [{
      id: "amsterdam-centraal-near",
      owner: "amsterdam-centraal",
      at: [f.cx, f.platY, f.cz],
      yaw: f.yaw,
      scale: 1 / CITY_UNIT,
    }];
  }
  return [];
}
