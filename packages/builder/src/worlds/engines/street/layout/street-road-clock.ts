// The clock the cars of the streets drive by. A session steps many seconds of its day at a time and a car covers about
// nine metres in one step, so played in real time it would crawl. The road's clock runs ahead of the session's then: a
// step of it takes one second on the screen, 9 m/s, a car's pace in town, from real time up to the speed at which the
// session itself steps once a second. Played faster than that, both clocks go together.
//
// Where a car is follows from the clock alone, and where two would touch one is set back by whole car lengths
// (street-traffic-placement.ts). At a real pace one sees that, so a car in view goes there as a car does: it waits until
// its place has caught up, or drives up to it.
import type { FlowSample } from "../../../core/index.ts";
import type { ThroughDrive } from "./street-traffic-routes.ts";

export interface RoadMoment {
  /** The road's own tick: the session's, and what the road ran ahead of it. */
  readonly tick: number;
  /** The seconds of a car's drive in one of the road's ticks. */
  readonly tickSeconds: number;
  readonly through: ThroughDrive | undefined;
  /** Where a car in view stands on its road of `length`, when its place is at `dist` and it covers `speed` a tick. */
  readonly settle: Settle;
}
export type Settle = (id: string, dist: number, length: number, speed: number) => number;
interface RoadFrame { readonly renderTick: number; readonly tickSeconds?: number; readonly playbackSecondsPerTick?: number; readonly flows?: FlowSample | undefined }

/** So long (s) a change of the playback speed takes to reach the cars: they speed up or slow down, none jumps. */
const EASE = .7;
/** A step of the clock longer than this (ticks) is a jump to another moment. */
const JUMP = 3;
/** One second of a car's drive on the screen, in the road's ticks: 41 km/h on average. */
const TOWN = 1.25;
/** A car drives up to its place this much faster than its pace; one farther off than this (units) has another place altogether. */
const CATCH_UP = 1.6, FAR = 45;

export function roadClock(): (frame: RoadFrame) => RoadMoment {
  let last: number | undefined, ahead = 0, rate = 1, drive = 1, road = 0;
  const seen = new Map<string, { dist: number; at: number }>();
  const settle: Settle = (id, dist, length, speed) => {
    const car = seen.get(id);
    if (!car || road - car.at > JUMP) { seen.set(id, { dist, at: road }); return dist; }
    const way = dist - car.dist, off = way - Math.round(way / length) * length;
    if (Math.abs(off) > Math.min(FAR, length / 3)) car.dist = dist;
    else car.dist = (car.dist + Math.max(0, Math.min(off, CATCH_UP * speed * (road - car.at)))) % length;
    car.at = road;
    return car.dist;
  };
  return ({ renderTick: tick, tickSeconds = 1, playbackSecondsPerTick: seconds = 0, flows }) => {
    // Eased is what the screen shows: the road's ticks a second there.
    const wanted = Math.max(1, Math.min(tickSeconds, seconds) * TOWN) / (seconds || 1), step = last === undefined ? Infinity : tick - last;
    if (step < 0 || step > JUMP) { ahead = 0; rate = wanted; drive = tickSeconds / Math.max(1, wanted * (seconds || 1)); seen.clear(); }
    else if (step > 0) {
      const ease = Math.exp(-step * seconds / EASE), eased = wanted + (rate - wanted) * ease;
      ahead += step * ((rate + eased) / 2 * (seconds || 1) - 1);
      rate = eased;
      // How cars brake and pull away follows more slowly.
      const steady = tickSeconds / Math.max(1, wanted * (seconds || 1));
      drive = steady * (drive / steady) ** ease ** .25;
    }
    const pace = rate * (seconds || 1);
    last = tick; road = tick + ahead;
    if (seen.size > 4000) for (const [id, { at }] of seen) if (road - at > JUMP) seen.delete(id);
    return { settle, tick: road, tickSeconds: drive, through: flows?.through && { flow: flows.through, tick, pace } };
  };
}
