// Selects the authored Berlin Hauptbahnhof PBR GLB (near desktop vs lightweight phone tier)
// when the camera is close to the station, and hides upper/lower groups cleanly per cutaway floor.
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { qualityProfile, type LandmarkGlbDraw } from "../../../shared/three/index.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";

// Distance thresholds in scene units (CITY_UNIT = 2.4 m/unit): load only when near the station.
const MAX_LOAD_UNITS = 290;
const NEAR_DETAIL_UNITS = 155;

type QualityTier = ReturnType<typeof qualityProfile>["tier"];

/** Returns the active Berlin Hauptbahnhof GLB draw when camera is within load range, else empty. */
export function berlinHbfGlbDraws(
  map: CityMap | null | undefined,
  camera: Pick<SceneCamera, "center" | "w" | "perspective">,
  cutawayId?: string | null,
  cutawayFloor?: number | null,
  tier: QualityTier = qualityProfile().tier,
): readonly LandmarkGlbDraw[] {
  if (!map || map.city !== "berlin") return [];
  const hbf = findHauptbahnhof(map);
  if (!hbf) return [];
  const eye = camera.perspective?.eye ?? camera.center;
  const dist = Math.hypot((eye[0] ?? 0) - hbf.centre[0], (eye[2] ?? 0) - hbf.centre[1]);
  if (dist > MAX_LOAD_UNITS) return [];

  const frame = hauptbahnhofFrame(hbf);
  const lowTier = tier === "low" || camera.w <= 640 || dist > NEAR_DETAIL_UNITS;
  const id = lowTier ? "berlin-hbf-phone" : "berlin-hbf-near";

  let hideGroups: readonly string[] = ["Hbf_Tiefbahnhof"];
  if (cutawayId === "hauptbahnhof") {
    if (cutawayFloor === 0) hideGroups = ["Hbf_Exterior", "Hbf_UpperStadtbahn", "Hbf_MainHall"];
    else if (cutawayFloor === 1 || cutawayFloor === 2) hideGroups = ["Hbf_UpperStadtbahn", "Hbf_Tiefbahnhof"];
    else hideGroups = ["Hbf_Tiefbahnhof"];
  }

  return [{
    id,
    owner: "hauptbahnhof",
    at: [frame.centre[0], GROUND_Y, frame.centre[1]],
    yaw: frame.yaw,
    scale: 1 / CITY_UNIT,
    hideGroups,
  }];
}
