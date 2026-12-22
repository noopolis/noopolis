// Resolves lazily loaded Cycles-baked PBR station place GLBs when the camera approaches a Part 4 station.
import { qualityProfile, type LandmarkGlbDraw, type QualityTier } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { parisBirHakeimFrameForTest } from "./station-place-paris.ts";

const MAX_LOAD_UNITS = 260;

/** Returns active station place GLB draws for the current city when the camera is within load range. */
export function stationPlaceGlbDraws(
  map: CityMap | null | undefined,
  camera: Pick<SceneCamera, "center" | "w" | "perspective">,
  tier: QualityTier = qualityProfile().tier,
): readonly LandmarkGlbDraw[] {
  if (!map) return [];
  const eye = camera.perspective?.eye ?? camera.center;
  if (map.city === "paris") {
    const f = parisBirHakeimFrameForTest(map);
    if (!f) return [];
    const dist = Math.hypot((eye[0] ?? 0) - f.cx, (eye[2] ?? 0) - f.cz);
    if (dist > MAX_LOAD_UNITS) return [];
    void tier;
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
