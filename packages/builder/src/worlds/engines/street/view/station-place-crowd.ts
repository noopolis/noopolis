// The commuters on the platforms of an authored station hall (Detailed look only): people who wait, talk, sit and stroll,
// placed clear of the riders' strip, the stairs and the walls. The clock drives them, so a replay shows the same crowd.
import { MODEL_PER_METRE, robotSeatHeight, walkPhaseFromDistance } from "../../../shared/layout/index.ts";
import { landmarkState } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BIR_HAKEIM_PLAN } from "../layout/paris-bir-hakeim-plan.ts";
import { birHakeimLocalToWorld, type BirHakeimTrackFrame } from "../layout/paris-bir-hakeim-track.ts";
import { BIR_HAKEIM_HALL, birHakeimHall } from "../three/station-place-paris.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Adults in plain, dark or pale everyday clothes, women and men in turn.
const COMMUTERS = [
  126, 18, 131, 39, 185, 65, 188, 115, 215, 144, 264, 145, 387, 172, 505, 199, 507, 232, 542, 243, 549, 245,
  578, 359, 740, 373, 820, 393, 1009, 404, 1012, 406, 1026, 408, 1028, 416, 1049, 449, 1100, 463, 1240, 496, 1283, 501,
  1303, 522, 1344, 574,
] as const;

const WALK_MPS = 1.05, TURN_S = 3.5;

// Someone on a platform `t` metres from the middle of the hall, looking along (ds, dt): dt < 0 looks at the tracks.
interface Spot {
  readonly s: number; readonly t: number; readonly ds: number; readonly dt: number;
  readonly activity: string;
  readonly seated?: boolean;
  /** Metres walked along the platform and back, from `s` on. */
  readonly stroll?: number;
}

const { benches } = BIR_HAKEIM_PLAN;
const seat = (row: number, place: number, activity: string): Spot =>
  ({ s: benches.at[row]! + (place - 1.5) * 0.95, t: benches.seat, ds: 0, dt: -1, activity, seated: true });
const stand = (s: number, t: number, ds: number, dt: number, activity: string): Spot => ({ s, t, ds, dt, activity });
const stroll = (s: number, length: number): Spot => ({ s, t: 5.4, ds: 1, dt: 0, activity: "browsing", stroll: length });
const pair = (s: number, t: number): Spot[] => [stand(s - 0.42, t, 1, -0.25, "talking"), stand(s + 0.42, t - 0.12, -1, 0.1, "listening")];

const PLATFORMS: readonly { readonly side: 1 | -1; readonly spots: readonly Spot[] }[] = [
  { side: 1, spots: [
    seat(0, 0, "checking"), seat(0, 1, "browsing"), seat(1, 1, "checking"), seat(1, 3, "browsing"), seat(2, 0, "talking"), seat(2, 1, "listening"), seat(3, 2, "checking"),
    ...pair(-34.5, 6.4), ...pair(-18.8, 6.45), ...pair(10.4, 6.35),
    stand(-37.6, 6.3, -0.3, -1, "checking"), stand(-22.6, 6.4, 0.2, -1, "checking"), stand(-15.2, 6.5, 0.8, -0.6, "browsing"),
    stand(-5.6, 6.35, -0.4, -1, "checking"), stand(-2.1, 6.5, 0.1, -1, "browsing"), stand(13.4, 6.4, 1, -0.3, "checking"),
    stand(27.6, 6.3, -0.5, -1, "checking"), stand(37.2, 6.35, -0.9, -0.5, "browsing"),
    stroll(-31, 11), stroll(-8, 14), stroll(28, 9),
  ] },
  { side: -1, spots: [
    seat(0, 1, "checking"), seat(0, 2, "browsing"), seat(1, 0, "talking"), seat(1, 1, "listening"), seat(2, 2, "checking"), seat(2, 3, "browsing"), seat(3, 0, "browsing"), seat(3, 2, "checking"),
    ...pair(-31.8, 6.4), ...pair(-4.6, 6.4), ...pair(28.6, 6.35),
    stand(-36.4, 6.4, 0.4, -1, "checking"), stand(-21.4, 6.3, -0.1, -1, "browsing"), stand(-17.2, 6.45, 0.5, -1, "checking"),
    stand(0.6, 6.4, 0.3, -1, "checking"), stand(9.6, 6.5, -0.6, -0.8, "browsing"), stand(14.2, 6.35, 0.2, -1, "checking"),
    stand(38.4, 6.4, -1, -0.4, "checking"),
    stroll(-26, 12), stroll(2, 12),
  ] },
];

// Where a stroller is `time` seconds in: along, a pause to turn round, back, and another. `turn` runs 0 (ahead) to 1 (back).
function strollAt(length: number, time: number): { along: number; walked: number; turn: number; moving: boolean } {
  const leg = length / WALK_MPS, cycle = 2 * (leg + TURN_S), laps = Math.floor(time / cycle), at = time - laps * cycle;
  const done = laps * 2 * length;
  if (at < leg) return { along: at * WALK_MPS, walked: done + at * WALK_MPS, turn: 0, moving: true };
  if (at < leg + TURN_S) return { along: length, walked: done + length, turn: (at - leg) / TURN_S, moving: false };
  const back = at - leg - TURN_S;
  if (back < leg) return { along: length - back * WALK_MPS, walked: done + length + back * WALK_MPS, turn: 1, moving: true };
  return { along: 0, walked: done + 2 * length, turn: 1 + (back - leg) / TURN_S, moving: false };
}

function hallCrowd(f: BirHakeimTrackFrame, timeSec: number, scale: number): StreetPose[] {
  const out: StreetPose[] = [];
  for (const { side, spots } of PLATFORMS) for (const spot of spots) {
    const seed = COMMUTERS[out.length % COMMUTERS.length]!, walk = spot.stroll ? strollAt(spot.stroll, timeSec + seed % 40) : undefined;
    const [x, z] = birHakeimLocalToWorld(f, spot.s + (walk?.along ?? 0), side * spot.t);
    const facing = Math.atan2(f.uz * spot.ds + f.vz * side * spot.dt, f.ux * spot.ds + f.vx * side * spot.dt);
    const moving = walk?.moving ?? false, stride = moving ? walk!.walked / CITY_UNIT : 0, phase = moving ? walkPhaseFromDistance(stride, scale) : 0;
    // A sitter's hips rest on the bench: the pose is placed by the feet of a chair of the body's own height.
    const lift = spot.seated ? benches.height - robotSeatHeight / MODEL_PER_METRE : 0;
    out.push({
      id: `hub-bir-hakeim.commuter.${seed}`, mode: "walk", surface: "platform",
      at: [x, f.platY + lift / CITY_UNIT, z],
      heading: facing + Math.PI * (walk?.turn ?? 0),
      scale, moving, stride, stage: moving ? "walking" : "waiting", activity: spot.activity,
      ...(spot.seated && { posture: "seated", rest: { kind: "transit", floor: benches.height / CITY_UNIT } }),
      ...(moving && { step: Math.sin(phase), passing: Math.cos(phase) }),
    });
  }
  return out;
}

/** The commuters on the platforms of the city's authored hall, once the hall itself is drawn. */
export function stationPlaceCrowdPoses(map: CityMap | undefined, renderTick: number, tickSeconds: number, scale: number): StreetPose[] {
  const hall = birHakeimHall(map);
  return hall && landmarkState(BIR_HAKEIM_HALL) === "ready" ? hallCrowd(hall, renderTick * Math.max(0.1, tickSeconds), scale) : [];
}
