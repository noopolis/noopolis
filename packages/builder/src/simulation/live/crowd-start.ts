// When the crowd of a session that already plays without it comes in. Working out a city's day and opening its world
// takes seconds and the clock never waits, so the day is opened for the minute the clock shows once that is done.

/** The playing clock: at `tick` when it was `at` (ms), going `rate` ticks a ms (0 while paused); `slower` asks for more
 *  time after a session came in too late. */
export interface CrowdClock { tick: number; at: number; rate: number; slower?: number }
/** The clock to come in on, or the tick a kept session's crowd came in at. */
export type CrowdStart = CrowdClock | { from: number };

// Opening a session against compiling it, on the same machine: the world itself, and more for every million people.
const OPENING = 1.2, PER_MILLION = 1.8;

/** The tick to come in at, asked just before the day of `people` opens: by then the compile, which took `spent` ms, has
 *  shown how fast this machine is. */
export function crowdStart(start: CrowdStart, people: number, spent: number, now = Date.now()): number {
  if ("from" in start) return start.from;
  const opening = spent * (OPENING + PER_MILLION * people / 1e6) * (start.slower ?? 1);
  return start.tick + (now + opening - start.at) * start.rate;
}

/** Start on a tick the clock has already reached. Only a worker that lost ground in replay
 *  needs a head start, and only while the clock is advancing at least once a second. */
export function openingTick(start: CrowdStart, people: number, spent: number): number {
  if ("from" in start) return start.from;
  return start.rate >= .001 && (start.slower ?? 1) > 1 ? crowdStart(start, people, spent) : start.tick;
}
