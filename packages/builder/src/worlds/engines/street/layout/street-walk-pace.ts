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

// How full a busy street is through the day, by the hour: to work, at noon, home again, and a quiet night.
const HOURS: readonly (readonly [hour: number, share: number])[] = [
  [0, .15], [5, .1], [7, .6], [8, 1], [9, .9], [10.5, .4], [12.5, .45], [14.5, .45], [16, .8], [17, 1], [18.5, .95], [20, .55], [22, .25], [24, .15],
];
/** The share of the most people a street carries at a minute of the day; all of it where the time is not known. */
export function busyAt(minute: number | undefined): number {
  if (minute === undefined) return 1;
  const hour = ((minute % 1440) + 1440) % 1440 / 60, next = HOURS.findIndex(([at]) => at > hour), [a, low] = HOURS[next - 1]!, [b, high] = HOURS[next]!;
  return low + (high - low) * (hour - a) / (b - a);
}
