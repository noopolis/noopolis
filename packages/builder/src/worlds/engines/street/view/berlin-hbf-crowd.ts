// Living Berlin Hauptbahnhof winter-dressed commuter crowd driven by the simulation clock:
// places in the halls, on the escalators, the forecourt and the lower platforms (berlin-hbf-crowd-places.ts), detailed look only.
import type { StationWindow } from "./street-station-window.ts";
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
// scarves and differ in colour, so that the whole crowd costs a few dozen draws. The same holds for the robots they are by default.
const WINTER_COMMUTER_SEEDS = [
  15179147, 37599477, 39928761, 22305054, 21818320, 14759422, 35455913, 26928166, 6440800, 8280067, 33549543,
  14807504, 19187301, 28474976, 14215242, 10294922, 9643411, 8279517, 20823690, 38865010, 28964645, 6262957, 19068954,
  8636709, 11098666, 14964216, 22035413, 33151406, 38051487, 5260429, 7373535, 8814220, 6674091, 985585, 38795419,
  4955531, 38751405, 34149735, 15610504, 13018955, 29821893, 33158818, 36200553, 9849335, 16891009, 3834691, 38868196,
  36299599, 7483942, 38884397, 2988739, 3495588, 29334785, 20457777, 17919251, 7224578, 36364038, 4985855, 9967608,
  11311262, 29396868, 39813345, 1820566, 39243964, 4035457, 27091582, 27847692, 20530724, 36646674, 35925139,
  36770030, 25999116, 33420230, 7177699, 25006351, 20208233, 12169969, 29484417, 26445634, 3260037, 13680855, 733927,
  23654692, 3663343, 8879314, 7673288, 21743397, 24727830, 4486682, 14864599, 11980901, 459855, 3123245, 5617994,
  961483, 2348651, 3832005, 32942086, 13569238, 12908909, 24775953, 29457280, 26805912, 9659549, 1737561, 2289505,
  25705918, 16293395, 3183890, 24380497, 10200703, 16580087, 12511602, 2321226, 11144641, 26984133, 5406622, 35086046,
  27493064, 20999640, 23866036, 25568381, 6910513, 24193572, 13462179, 31993560, 21340934, 39362260, 26690465,
  21379418, 36771197, 6221437, 21382638, 25428128, 14057013, 34794073, 3030941, 30759537, 18779705, 19525434,
  11464605, 7739596, 22421976, 2042079, 4934954, 16575600, 38190323, 16505427, 3278404, 33124803,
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
  near?: StationWindow,
): StreetPose[] {
  if (!modelStands || look !== "detailed" || cityId !== "berlin" || !map) return [];
  const hbf = findHauptbahnhof(map);
  if (!hbf || (near && !near(...hbf.box))) return [];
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
      unfading: true,
      ...(seated ? { posture: "seated", rest: { kind: "transit" } } : {}),
      ...(moving ? { step: Math.sin(phase), passing: Math.cos(phase) } : {}),
    });
  }
  return out;
}
