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
  readonly drivers: RoadDrivers | undefined;
  /** The session's own tick and cycle links, so drivers can see cyclists on the road. */
  readonly sessionTick?: number | undefined;
  readonly cycleLinks?: readonly number[] | undefined;
  /** Set on the first frame after a jump or reset, so drivers run in before the picture is drawn. */
  readonly jumped?: boolean | undefined;
}
interface RoadFrame {
  readonly renderTick: number;
  readonly tickSeconds?: number;
  readonly playbackSecondsPerTick?: number;
  readonly flows?: FlowSample | undefined;
  readonly cycleLinks?: readonly number[] | undefined;
  readonly roadAhead?: number | undefined;
}

/** So long (s) a change of the playback speed takes to reach the cars: they speed up or slow down, none jumps. */
const EASE = .7;
const CYCLE_LINKS_SYM = Symbol.for("noopolis.cycleLinks");
type FlowWithCycles = FlowSample & { readonly [CYCLE_LINKS_SYM]?: readonly number[] | undefined };
/** One second of a car's drive on the screen, in the road's ticks: about 30 to 33 km/h at noon with the lights. */
export const TOWN = 1.25;

export function roadClock(): (frame: RoadFrame) => RoadMoment {
  let last: number | undefined, ahead = 0, rate = 1, drive = 1;
  const drivers = roadDrivers();
  return ({ renderTick: tick, tickSeconds = 1, playbackSecondsPerTick: seconds = 0, flows, cycleLinks, roadAhead }) => {
    // Old recordings without through traffic keep the session's own clock and stateless placement.
    if (!flows?.through) {
      last = undefined; ahead = 0; rate = 1; drive = tickSeconds; drivers.clear();
      return { drivers: undefined, tick, tickSeconds, through: undefined };
    }
    const pace0 = Math.max(1, Math.min(tickSeconds, seconds) * TOWN);
    const wanted = pace0 / (seconds || 1), step = last === undefined ? Infinity : tick - last;
    let jumped = false;
    if (step < 0 || step > JUMP) {
      ahead = roadAhead ?? tick * (pace0 - 1);
      rate = wanted;
      drive = tickSeconds / pace0;
      drivers.clear();
      jumped = true;
    } else if (step > 0) {
      const ease = Math.exp(-step * seconds / EASE), eased = wanted + (rate - wanted) * ease;
      ahead += step * ((rate + eased) / 2 * (seconds || 1) - 1);
      rate = eased;
      // How cars brake and pull away follows more slowly.
      const steady = tickSeconds / pace0;
      drive = steady * (drive / steady) ** ease ** .25;
    }
    const pace = rate * (seconds || 1);
    const road = tick + ahead;
    last = tick;
    const bikes = cycleLinks ?? (flows as FlowWithCycles)[CYCLE_LINKS_SYM];
    return {
      drivers, tick: road, tickSeconds: drive, sessionTick: tick,
      ...(bikes && { cycleLinks: bikes }),
      ...(jumped && { jumped }),
      through: { flow: flows.through, tick, pace, ...(flows.through.road && { seconds: tickSeconds }) },
    };
  };
}
