// When the crowd of a session that already plays without it comes in. Working out a city's day and opening its world
// takes seconds and the clock never waits, so the day is opened for the minute the clock shows once that is done.
import type { LiveWorld } from "./live-routines.ts";

/** The playing clock: at `tick` when it was `at` (ms), going `rate` ticks a ms (0 while paused); `slower` asks for more
 *  time after a session came in too late. */
export interface CrowdClock { tick: number; at: number; rate: number; slower?: number }
/** The clock to come in on, or the tick a kept session's crowd came in at. */
export type CrowdStart = CrowdClock | { from: number };

// Opening a session against compiling it, on the same machine: the world itself, and more for every million people.
const OPENING = 1.7, PER_MILLION = 1.5;

/** Asked just before the day opens, by when the compile has shown how fast this machine is: the tick to come in at. */
export function crowdStart(start: CrowdStart, now: () => number = Date.now): (world: LiveWorld) => number {
  if ("from" in start) return () => start.from;
  const began = now();
  return (world) => {
    const people = Object.values(world.cohorts ?? {}).reduce((sum, cohort) => sum + (cohort.count ?? 0), 0);
    const opening = (now() - began) * (OPENING + PER_MILLION * people / 1e6) * (start.slower ?? 1);
    return start.tick + (now() + opening - start.at) * start.rate;
  };
}
