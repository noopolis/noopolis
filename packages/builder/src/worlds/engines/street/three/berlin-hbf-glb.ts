// Selects the authored Berlin Hauptbahnhof PBR GLB (near desktop vs lightweight phone tier)
// when the camera is close to the station, hides upper/lower groups cleanly per cutaway floor,
// and emits stencil ground cavities for the wells of its halls down to the shopping level and the tracks.
import { renderLook, type RenderLook } from "../../../core/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { qualityProfile, type LandmarkGlbDraw } from "../../../shared/three/index.ts";
import { findHauptbahnhof, hauptbahnhofFrame, type HbfFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";

// Distance thresholds in scene units (CITY_UNIT = 2.4 m/unit): load only when near the station.
const MAX_LOAD_UNITS = 290;
const NEAR_DETAIL_UNITS = 155;

type QualityTier = ReturnType<typeof qualityProfile>["tier"];

type Rect = readonly [west: number, east: number, north: number, south: number];
// Two escalator wells down to the shopping level in local metres, and the open north hall down to the tracks
const HALL_WELLS: readonly Rect[] = [
  [-16.5, -3.4, -14.0, 2.30],
  [3.4, 16.5, -14.0, 2.30],
  [-15.8, 16.4, -67.4, -14.0],
];
// The whole lower hall with its tunnels: its tracks lie below the city's ground
export const HBF_LOWER_HALL: Rect = [-44, 45, -118, 118];
const LOWER_HALL: readonly Rect[] = [HBF_LOWER_HALL];
// The cut stands just over the ground and once more just under it, for an eye close above it.
const CUT_LEVELS = [0.01, -0.02];

const cavities = new WeakMap<HbfFrame, Map<readonly Rect[], Float32Array>>();

function hbfCavity(frame: HbfFrame, rects: readonly Rect[]): Float32Array {
  const known = cavities.get(frame) ?? new Map<readonly Rect[], Float32Array>(), cached = known.get(rects);
  if (cached) return cached;
  const out = new Float32Array(rects.length * CUT_LEVELS.length * 6 * 6);
  const pt = (sM: number, tM: number): readonly [number, number] => [
    frame.centre[0] + frame.ew[0] * (sM / CITY_UNIT) + frame.ns[0] * (tM / CITY_UNIT),
    frame.centre[1] + frame.ew[1] * (sM / CITY_UNIT) + frame.ns[1] * (tM / CITY_UNIT),
  ];
  let i = 0;
  const push = (x: number, y: number, z: number) => {
    out[i++] = x; out[i++] = GROUND_Y + y; out[i++] = z;
    out[i++] = 0; out[i++] = 0; out[i++] = 0;
  };
  for (const y of CUT_LEVELS) for (const [s0, s1, t0, t1] of rects) {
    const [x0, z0] = pt(s0, t0), [x1, z1] = pt(s1, t0), [x2, z2] = pt(s1, t1), [x3, z3] = pt(s0, t1);
    push(x0, y, z0); push(x1, y, z1); push(x2, y, z2);
    push(x0, y, z0); push(x2, y, z2); push(x3, y, z3);
  }
  known.set(rects, out);
  cavities.set(frame, known);
  return out;
}

/** Returns the active Berlin Hauptbahnhof GLB draw when in Detailed look and within load range, else empty. */
export function berlinHbfGlbDraws(
  map: CityMap | null | undefined,
  camera: Pick<SceneCamera, "center" | "w" | "perspective">,
  cutawayId?: string | null,
  cutawayFloor?: number | null,
  tier: QualityTier = qualityProfile().tier,
  look: RenderLook = renderLook(),
): readonly LandmarkGlbDraw[] {
  if (look !== "detailed" || !map || map.city !== "berlin") return [];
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
  const hallVisible = !hideGroups.includes("Hbf_MainHall");

  return [{
    id,
    owner: "hauptbahnhof",
    at: [frame.centre[0], GROUND_Y, frame.centre[1]],
    yaw: frame.yaw,
    scale: 1 / CITY_UNIT,
    hall: true,
    hideGroups,
    groundCavity: hbfCavity(frame, hallVisible ? HALL_WELLS : LOWER_HALL),
  }];
}
