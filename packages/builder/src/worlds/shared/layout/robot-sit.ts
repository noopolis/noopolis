import { smooth, type Point3 } from "../../core/index.ts";
import type { SitMotion } from "./home-place.ts";

// How far a robot's feet move ahead of its hips as its legs bend from standing to seated (machines.py: the toe goes
// from under the hip to 0.22 ahead) and how high it rides as it swivels on the seat, in its own units.
export const ROBOT_SEATED_FEET = .22, ROBOT_PERCH = .07;

export interface RobotSitting { at: Point3; heading: number; bend: number }

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
const toward = (from: number, to: number, share: number): number => from + wrap(to - from) * share;

// A robot sitting down onto a seat tucked under a desk, or standing up from it (`sit.settled`, 0 standing beside the
// seat to 1 seated at `seat` facing `seatHeading`). It turns its back to the seat's side, bends its legs while its hips
// move back onto the seat's side edge, so its feet stay where they stand, then swivels in on the seat to face the desk.
// It never stands over the seat or the desk. One place and bend for each point of the motion, so seeking lands where
// playing does.
export function robotSitting(sit: SitMotion, seat: Point3, seatHeading: number, scale: number): RobotSitting {
  const u = Math.min(1, Math.max(0, sit.settled)), [sx, sy, sz] = sit.stand, [cx, cy, cz] = seat;
  const ax = Math.cos(seatHeading), az = Math.sin(seatHeading), vx = sx - cx, vz = sz - cz, along = vx * ax + vz * az;
  let wx = vx - ax * along, wz = vz - az * along, size = Math.hypot(wx, wz);
  if (size < 1e-6) [wx, wz, size] = [vx, vz, Math.hypot(vx, vz)];
  if (size < 1e-6) [wx, wz, size] = [-ax, -az, 1];
  wx /= size; wz /= size;
  const reach = Math.hypot(vx, vz), frontal = reach > 1e-6 ? smooth(.5, .9, along / reach) : 0;
  const turn = smooth(0, .3, u), bend = frontal > .5 ? smooth(.7, .98, u) : smooth(.3, .6, u);
  const swivel = frontal > .5 ? smooth(.24, .7, u) : smooth(.6, .95, u), back = ROBOT_SEATED_FEET * scale * bend * (1 - frontal);
  const hx = sx - wx * back, hz = sz - wz * back;
  // Swivelling in, it rides high on the seat, its feet off the floor, so its seated thighs pass over the cushion.
  // Backing straight onto a train seat, lift clear of the cushion first before sliding back over it.
  const perch = ROBOT_PERCH * scale * (1 - .75 * frontal) * (smooth(.5, .62, u) - smooth(.93, 1, u));
  const liftY = frontal > .5 ? smooth(.02, .26, u) : bend;
  const heading = frontal > .5 ? toward(sit.facing, seatHeading, swivel) : toward(toward(sit.facing, Math.atan2(wz, wx), turn), seatHeading, swivel);
  return { at: [hx + (cx - hx) * swivel, sy + (cy - sy) * liftY + perch, hz + (cz - hz) * swivel], heading, bend };
}

interface SittingPose {
  at?: readonly number[] | undefined; heading?: number | undefined; scale?: number | undefined; posture?: string | undefined;
  moving?: boolean | undefined; sit?: SitMotion | undefined;
}

// A seated pose partway through sitting down or standing up, placed, turned and bent as robotSitting has it: standing
// until its legs start to bend, then seated.
export function robotSitPose<P extends SittingPose>(pose: P): P {
  const { sit, at } = pose;
  if (!sit || sit.settled >= 1 || at?.length !== 3) return pose;
  const robot = robotSitting(sit, [at[0]!, at[1]!, at[2]!], pose.heading ?? 0, pose.scale ?? 1);
  return { ...pose, at: robot.at, heading: robot.heading, posture: robot.bend > .01 ? "seated" : "standing", moving: false, sit: { ...sit, bend: robot.bend } };
}
