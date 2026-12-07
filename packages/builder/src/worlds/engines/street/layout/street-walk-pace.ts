// Walking pace for drawn people the view moves itself (street crowd, square strollers), in real metres
// per simulated second, so they keep the same pace as the simulation's own walkers at every speed.
import { worldUnitsPerMeter } from "@noopolis/model";

/** Simulated seconds in one step of the view's crowd clock (`crowdClock`). */
export const CROWD_CLOCK_SECONDS = 5;
/** Average urban walking pace, metres per second (the simulation's default walk speed). */
export const WALK_MPS = 1.34;

/** The view's crowd clock: render ticks of `tickSeconds` simulated seconds counted in crowd-clock steps. */
export function crowdClock(renderTick: number, tickSeconds: number | undefined): number {
  return renderTick * ((tickSeconds ?? CROWD_CLOCK_SECONDS) / CROWD_CLOCK_SECONDS);
}

/** Map units covered per crowd-clock step at `pace` metres per second, in a scene drawn at `residentScale`. */
export function unitsPerCrowdStep(residentScale: number, pace = WALK_MPS): number {
  return pace * CROWD_CLOCK_SECONDS * worldUnitsPerMeter(residentScale);
}
