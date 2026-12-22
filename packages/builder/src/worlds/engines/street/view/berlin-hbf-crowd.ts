// Living Berlin Hauptbahnhof winter-dressed commuter crowd driven by the simulation clock:
// places in the halls, on the escalators, the forecourt and the lower platforms (berlin-hbf-crowd-places.ts), detailed look only.
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import { liveNoise, renderLook, type RenderLook } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { HBF_HALL_PLACES, HBF_TIEF_PLACES, type HbfPlace } from "./berlin-hbf-crowd-places.ts";

// Deterministic adult commuter seeds with natural hair and muted Berlin winter coats.
const WINTER_COMMUTER_SEEDS = [
  130710, 13355, 60026, 149781, 28243, 47103, 193788, 78185, 193983, 68516, 58673, 93070, 219255, 151578, 237699,
  89963, 267389, 172210, 95324, 401464, 106036, 363248, 475363, 169377, 530166, 416043, 106787, 186133, 677937,
  491330, 684928, 90017, 695085, 493645, 222479, 166586, 542230, 223270, 554124, 268199, 254468, 703693, 126665,
  313712, 301271, 434397, 337834, 498835, 130855, 560670, 415088, 676861, 427844, 677932, 156137, 771388, 433994,
  540110, 167501, 541767, 555819, 140501, 162054, 166359, 198874, 202087, 239278, 248049, 282118, 325644, 497410,
  504921, 581795, 584112, 629353, 629521, 665424, 827145, 3336, 6227, 10084, 29250, 29397, 29740, 30104, 30517,
  33457, 34486, 41255,
] as const;

// The glass portals end the halls; the south one stands askew.
const indoors = (s: number, t: number): boolean => t > -80 && t < 71.1 + 0.42 * s;

interface HbfSpot {
  readonly id: string;
  readonly place: HbfPlace;
}

const spotsOf = (places: readonly HbfPlace[]): readonly HbfSpot[] =>
  places.map((place, n) => ({ id: `hub-hbf.w.${WINTER_COMMUTER_SEEDS[n % WINTER_COMMUTER_SEEDS.length] ?? 40}`, place }));

const WALK_SPEED = 1.15;

let hallSpots: readonly HbfSpot[] | undefined, tiefSpots: readonly HbfSpot[] | undefined;

/** Deterministic animated Berlin Hauptbahnhof winter-coat commuters across hall, escalators, plaza and underground platforms. */
export function hauptbahnhofCrowdPoses(
  cityId: string | undefined,
  map: CityMap | undefined,
  cutawayId: string | null | undefined,
  cutawayFloor: number | null | undefined,
  renderTick: number,
  tickSeconds: number,
  scale: number,
  look: RenderLook = renderLook(),
): StreetPose[] {
  if (look !== "detailed" || cityId !== "berlin" || !map) return [];
  const hbf = findHauptbahnhof(map);
  if (!hbf) return [];
  const frame = hauptbahnhofFrame(hbf);
  const underground = cutawayId === "hauptbahnhof" && cutawayFloor === 0;
  const spots = underground ? (tiefSpots ??= spotsOf(HBF_TIEF_PLACES)) : (hallSpots ??= spotsOf(HBF_HALL_PLACES));
  const clockSec = renderTick * Math.max(1, tickSeconds);

  const out: StreetPose[] = [];
  for (const { id, place } of spots) {
    const [s0, t0, z, ds, dt, span, activity] = place, moving = span > 0, seated = activity === "seated";
    const seed = liveNoise(id, "hbf-crowd"), len = Math.hypot(ds, dt) || 1;
    let dirS = ds / len, dirT = dt / len, s = s0, t = t0, stride = 0;

    if (moving) {
      const dist = (clockSec * WALK_SPEED + seed * span * 2) % (span * 2);
      const forward = dist < span;
      const offset = (forward ? dist : span * 2 - dist) - span * 0.5;
      s += dirS * offset;
      t += dirT * offset;
      if (!forward) { dirS = -dirS; dirT = -dirT; }
      stride = dist / CITY_UNIT;
    }

    const wx = frame.centre[0] + (frame.ew[0] * s + frame.ns[0] * t) / CITY_UNIT;
    const wz = frame.centre[1] + (frame.ew[1] * s + frame.ns[1] * t) / CITY_UNIT;
    const wy = GROUND_Y + z / CITY_UNIT;
    const wDirX = frame.ew[0] * dirS + frame.ns[0] * dirT;
    const wDirZ = frame.ew[1] * dirS + frame.ns[1] * dirT;
    const heading = Math.atan2(wDirZ, wDirX) + (moving ? 0 : 0.14 * Math.sin(clockSec * 0.22 + seed * 6.28));
    const phase = moving ? walkPhaseFromDistance(stride, scale) : 0;

    out.push({
      id,
      mode: "walk",
      surface: "platform",
      at: [wx, wy, wz],
      heading,
      scale,
      moving,
      stride,
      stage: moving ? "walking" : "waiting",
      activity: seated ? "browsing" : activity,
      // Indoors the hall's lamps light a person; past the glass portals the open sky does.
      ...((underground || indoors(s, t)) && { windowLit: true }),
      ...(seated ? { posture: "seated", rest: { kind: "transit" } } : {}),
      ...(moving ? { step: Math.sin(phase), passing: Math.cos(phase) } : {}),
    });
  }
  return out;
}
