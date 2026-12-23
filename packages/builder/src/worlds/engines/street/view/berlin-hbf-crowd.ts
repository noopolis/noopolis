// Living Berlin Hauptbahnhof winter-dressed commuter crowd driven by the simulation clock:
// places in the halls, on the escalators, the forecourt and the lower platforms (berlin-hbf-crowd-places.ts), detailed look only.
import { walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import { liveNoise, renderLook, type RenderLook } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { HBF_CROWD } from "../three/berlin-hbf-platforms.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { HBF_HALL_PLACES, HBF_TIEF_PLACES, type HbfPlace } from "./berlin-hbf-crowd-places.ts";

// Adults with natural hair in muted winter coats, one seed for each place. They share two builds, a few haircuts, bags and
// scarves and differ in colour, so that the whole crowd costs a few dozen draws.
const WINTER_COMMUTER_SEEDS = [
  590583, 477635, 390779, 53785, 792190, 26288, 36342, 642270, 337834, 737919, 109169, 617972, 3770, 400301, 356247,
  844920, 673156, 450740, 384688, 714447, 598762, 417132, 856990, 139391, 504695, 262396, 186124, 772867, 169970,
  73294, 879082, 499013, 134633, 617565, 391172, 190457, 761329, 445411, 550227, 677937, 341768, 751911, 437176,
  655135, 563963, 312324, 497071, 596156, 52905, 764494, 54103, 377869, 59378, 204199, 476507, 727090, 752039, 64570,
  34941, 566814, 325549, 600445, 555986, 377166, 822536, 857853, 892410, 721334, 869645, 786755, 469054, 772283,
  867467, 130710, 285760, 405021, 481598, 786288, 439920, 68516, 113344, 827489, 257813, 554164, 883704, 788423,
  544663, 459855, 333762, 308984, 860228, 594735, 112386, 514598, 673805, 15477, 263965, 196317, 834823, 632271,
  586086, 640703, 279143, 326935, 146349, 281908, 4082, 873357, 335866, 768628, 8658, 558788, 863061, 541546, 364668,
  164346, 251902, 373334, 480751, 707467, 698066, 710681, 343069, 553221, 237050, 511830, 478809, 856686, 825747,
  823591, 817789, 145308, 738501, 465423, 878494, 850820, 485717, 828330, 330491, 421191, 321605, 837351, 870320,
  27274, 126160, 452369, 785620, 208022, 720896, 727394,
] as const;

// The glass portals end the halls; the south one stands askew.
const indoors = (s: number, t: number): boolean => t > -80 && t < 71.1 + 0.42 * s;

interface HbfSpot {
  readonly id: string;
  readonly place: HbfPlace;
}

const spotsOf = (places: readonly HbfPlace[]): readonly HbfSpot[] =>
  places.map((place, n) => ({ id: `${HBF_CROWD}${WINTER_COMMUTER_SEEDS[n % WINTER_COMMUTER_SEEDS.length] ?? 40}`, place }));

const WALK_SPEED = 1.15;

let hallSpots: readonly HbfSpot[] | undefined, tiefSpots: readonly HbfSpot[] | undefined;

/** `modelStands` tells whether the station model is drawn: without its floors everybody above the ground would hang in the air.
 * Deterministic animated Berlin Hauptbahnhof winter-coat commuters across hall, escalators, plaza and underground platforms. */
export function hauptbahnhofCrowdPoses(
  cityId: string | undefined,
  map: CityMap | undefined,
  cutawayId: string | null | undefined,
  cutawayFloor: number | null | undefined,
  renderTick: number,
  tickSeconds: number,
  scale: number,
  look: RenderLook = renderLook(),
  modelStands = true,
): StreetPose[] {
  if (!modelStands || look !== "detailed" || cityId !== "berlin" || !map) return [];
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
