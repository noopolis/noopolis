// The clock the cars of the streets drive by. A session steps many seconds of its day at a time and a car covers about
// nine metres in one step, so played in real time it would crawl. The road's clock runs ahead of the session's then: a
// step of it takes one second on the screen, 9 m/s, a car's pace in town, from real time up to the speed at which the
// session itself steps once a second. Played faster than that, both clocks go together.
import type { FlowSample } from "../../../core/index.ts";
import { JUMP, roadDrivers, type RoadDrivers } from "./street-car-following.ts";
import type { ThroughDrive } from "./street-traffic-routes.ts";

export interface RoadMoment {
  /** The road's own tick: the session's, and what the road ran ahead of it. */
  readonly tick: number;
  /** The seconds of a car's drive in one of the road's ticks. */
  readonly tickSeconds: number;
  readonly through: ThroughDrive | undefined;
  readonly drivers: RoadDrivers;
}
interface RoadFrame { readonly renderTick: number; readonly tickSeconds?: number; readonly playbackSecondsPerTick?: number; readonly flows?: FlowSample | undefined }

/** So long (s) a change of the playback speed takes to reach the cars: they speed up or slow down, none jumps. */
const EASE = .7;
/** One second of a car's drive on the screen, in the road's ticks: 41 km/h on average. */
const TOWN = 1.25;

export function roadClock(): (frame: RoadFrame) => RoadMoment {
  let last: number | undefined, ahead = 0, rate = 1, drive = 1;
  const drivers = roadDrivers();
  return ({ renderTick: tick, tickSeconds = 1, playbackSecondsPerTick: seconds = 0, flows }) => {
    // Eased is what the screen shows: the road's ticks a second there.
    const wanted = Math.max(1, Math.min(tickSeconds, seconds) * TOWN) / (seconds || 1), step = last === undefined ? Infinity : tick - last;
    if (step < 0 || step > JUMP) { ahead = 0; rate = wanted; drive = tickSeconds / Math.max(1, wanted * (seconds || 1)); drivers.clear(); }
    else if (step > 0) {
      const ease = Math.exp(-step * seconds / EASE), eased = wanted + (rate - wanted) * ease;
      ahead += step * ((rate + eased) / 2 * (seconds || 1) - 1);
      rate = eased;
      // How cars brake and pull away follows more slowly.
      const steady = tickSeconds / Math.max(1, wanted * (seconds || 1));
      drive = steady * (drive / steady) ** ease ** .25;
    }
    const pace = rate * (seconds || 1);
    const road = tick + ahead;
    last = tick;
    drivers.begin(road);
    return { drivers, tick: road, tickSeconds: drive, through: flows?.through && { flow: flows.through, tick, pace } };
  };
}
