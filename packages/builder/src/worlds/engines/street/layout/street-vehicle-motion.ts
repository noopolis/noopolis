// How a road vehicle's body moves on its wheels, worked out from where its route puts it at nearby moments, so it is a
// pure function of the clock: the distance its wheels have rolled, its speed, the acceleration its springs feel
// (diving under braking, squatting as it pulls away, rocking back once it stops), how fast it turns, whether its brake
// lights burn and which indicator blinks before a turn.
import type { VehicleMotion } from "../../../shared/layout/index.ts";

// The springs: a body pitches about 1.1 times a second and settles in a couple of rocks.
const SPRING_HZ = 1.1, DAMPING = .42;
const STEP_S = .1, WINDOW = 16;
const BRAKE_LIGHT_MPS2 = -.6, TURN_AHEAD_S = 3.2, TURN_AHEAD_MIN_M = 14, TURN_ANGLE = .55, BLINK_HZ = 1.5;

const omega = 2 * Math.PI * SPRING_HZ, damped = omega * Math.sqrt(1 - DAMPING * DAMPING), gain = omega / Math.sqrt(1 - DAMPING * DAMPING);
// The springs' response to a unit jolt of acceleration, sampled once: the body's pitch is these weights over the
// accelerations of the last moments.
const impulse = Array.from({ length: WINDOW }, (_, k) => gain * Math.exp(-DAMPING * omega * k * STEP_S) * Math.sin(damped * k * STEP_S) * STEP_S);

const angleBetween = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export interface MotionClock {
  /** The render tick and the clock's seconds per tick. */
  readonly tick: number;
  readonly tickSeconds: number;
  /** World units per metre in this scene. */
  readonly metre: number;
}

/**
 * The motion of a vehicle whose unwrapped distance along its route at any tick is `travelAt`, and whose heading at a
 * distance along it is `headingAt`. The returned `travel` is in world units.
 */
export function routeMotion(travelAt: (tick: number) => number, headingAt: (travel: number) => number, clock: MotionClock,
  held = false): VehicleMotion {
  const { tick, tickSeconds, metre } = clock, step = STEP_S / Math.max(1e-3, tickSeconds), toMetres = 1 / metre;
  // Distances at one step ahead, now, and back over the springs' window.
  const at = (k: number): number => travelAt(tick - k * step);
  const ahead = at(-1), now = at(0);
  let pitchAccel = 0, accelNow = 0;
  let next = ahead, here = now;
  for (let k = 0; k < WINDOW; k++) {
    const back = at(k + 1);
    const accel = (next - 2 * here + back) * toMetres / (STEP_S * STEP_S);
    if (k === 0) accelNow = accel;
    pitchAccel += impulse[k]! * accel;
    next = here; here = back;
  }
  const speed = (ahead - at(1)) * toMetres / (2 * STEP_S);
  const turn = angleBetween(headingAt(at(1)), headingAt(ahead)) / (2 * STEP_S);
  const lookAhead = Math.max(TURN_AHEAD_MIN_M, speed * TURN_AHEAD_S) * metre;
  const bend = angleBetween(headingAt(now), headingAt(now + lookAhead));
  const seconds = tick * tickSeconds, lit = Math.floor(seconds * BLINK_HZ * 2) % 2 === 0;
  return {
    travel: now,
    speed,
    sprung: pitchAccel,
    turnRate: turn,
    braking: held || accelNow < BRAKE_LIGHT_MPS2,
    signal: lit && Math.abs(bend) > TURN_ANGLE ? Math.sign(bend) : 0,
  };
}
