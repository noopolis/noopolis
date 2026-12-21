// The thread of a city tour: which step of whose day it tells next. It stays with the person it told last while their day
// goes on, cuts to another of the cast when theirs has a step to show, never tells the same kind of chapter twice in a
// row nor one step twice, and once in the tour shows a train leaving town while the cast is still at home. When none of
// them has a step to show and none is on the way or about to leave, the clock may run fast to their next one; when every
// one of them is hours from their next trip, it chooses a new cast for what comes next.
import { normalizeLiveFrame } from "../../../core/index.ts";
import { castStep, frameMinute, HOME_LEAD, missed, nextDeparture, onTheWay, pickCast } from "./city-tour-cast.ts";
import { findMoments, frameVehicles, type Moment, type MomentKind, type MomentWorld } from "./city-moments.ts";

/** How far ahead of a trip the clock slows back to the tour's pace, in minutes of the day: it lands before the trip. */
export const SLOW_LEAD = HOME_LEAD + 1;
// Further from their next trip than this, a whole cast is let go for a new one.
const RECAST = 45;

export interface TourPlot {
  /** The people followed now, best first. */
  readonly cast: readonly string[];
  /** The next chapter's moment, best first, without taking it; null when nothing new is there to tell. Near the end of
   *  the tour (`strangers` false) it tells only of people already met, so the story closes on them. */
  next(frame: unknown, strangers?: boolean): Moment | null;
  /** Whether the frame still shows a step chosen earlier. */
  shows(frame: unknown, moment: Moment): boolean;
  /** The chapter about to play: it is not told again, and the next one may not be of its kind. */
  take(moment: Moment): void;
  /** Whether nothing is about to happen to anyone followed, so the clock may run fast. */
  idle(frame: unknown): boolean;
  /** Starts over: a new cast, nothing told. */
  reset(): void;
}

const RAIL = new Set(["train", "rail"]);
// Which steps come first when two people have one to show: someone on their way over someone staying put.
const URGENT: Readonly<Partial<Record<MomentKind, number>>> = { wait: 4, ride: 4, walk: 3, arrive: 3, chat: 2, work: 2, home: 1 };

export function tourPlot(people: readonly string[], world: MomentWorld): TourPlot {
  let cast: string[] = [], last: { kind: MomentKind; who: string | undefined } | undefined, interlude = false;
  const told = new Set<string>(), moved = new Set<string>(), rode = new Set<string>(), met = new Set<string>();
  const seen = (id: string): { arrived: boolean; rode: boolean } => ({ arrived: moved.has(id), rode: rode.has(id) });

  // Everyone in the cast seen on the way since the tour last told them at work has arrived when they stand there. Someone
  // who stays in past their trip leaves the cast, and the best of the rest takes their place.
  function watch(frame: unknown): void {
    const agents = normalizeLiveFrame(frame)?.agents ?? [], minute = frameMinute(frame);
    if (!cast.length) cast = pickCast(people, frame, world);
    else if (minute !== undefined) {
      const staying = cast.filter(id => !missed(world.person(id) ?? { name: id }, agents.find(a => a.id === id), minute));
      if (staying.length < cast.length) cast = pickCast(people.filter(id => !cast.includes(id) || staying.includes(id)), frame, world, cast.length, staying);
    }
    for (const agent of agents) {
      if (!cast.includes(agent.id)) continue;
      if (agent.moving) moved.add(agent.id);
      if (agent.stage === "riding") rode.add(agent.id);
      else if (!agent.moving && agent.place && world.place(agent.place)?.use !== "transit") rode.delete(agent.id);
    }
  }
  function steps(frame: unknown, strangers = true): Moment[] {
    return cast.flatMap((id, rank) => {
      if (!strangers && !met.has(id)) return [];
      const step = castStep(id, frame, world, seen(id));
      return step && !told.has(step.key) && step.kind !== last?.kind
        ? [{ ...step, score: (id === last?.who ? 10 : 0) + (URGENT[step.kind] ?? 0) - rank / 10 }] : [];
    }).sort((a, b) => b.score - a.score);
  }
  // A train on its way out of town, or pulling in to its last stop in town on the way out, seen from the platform.
  function leaving(frame: unknown): Moment | undefined {
    if (interlude || last?.kind === "board") return undefined;
    const trains = new Map(frameVehicles(frame, world).filter(v => RAIL.has(v.mode)).map(v => [v.id, v]));
    // Bound out of town after this stop is best: the shot sees it off.
    const out = (m: Moment): boolean => {
      const v = m.vehicle ? trains.get(m.vehicle) : undefined, after = v && m.stop ? world.stopsAhead(v.service, m.stop, 2)[1] : undefined;
      return !!v && !!after && world.edge(v.service, after);
    };
    const boards = findMoments(frame, world).filter(m => m.kind === "board" && !!m.vehicle && trains.has(m.vehicle) && !told.has(m.key));
    return boards.find(out) ?? boards[0];
  }
  function far(frame: unknown): boolean {
    const minute = frameMinute(frame), agents = normalizeLiveFrame(frame)?.agents ?? [];
    return minute !== undefined && cast.every(id => !onTheWay(agents.find(a => a.id === id), world) && nextDeparture(world.person(id), minute) > RECAST);
  }
  return {
    get cast() { return cast; },
    next(frame, strangers = true) {
      watch(frame);
      const step = steps(frame, strangers)[0];
      if (step) return step;
      // Between their steps, while they are all still at home, a train leaves town.
      const train = leaving(frame);
      if (train) return train;
      if (far(frame)) {
        const fresh = pickCast(people, frame, world).filter(id => !cast.includes(id));
        if (fresh.length && strangers) { cast = fresh; return steps(frame)[0] ?? null; }
      }
      return null;
    },
    shows: (frame, moment) => !!moment.who && castStep(moment.who, frame, world, seen(moment.who))?.key === moment.key,
    take(moment) {
      told.add(moment.key);
      last = { kind: moment.kind, who: moment.who };
      if (moment.who) met.add(moment.who);
      if (moment.kind === "board") interlude = true;
      if (moment.who && moment.kind === "work") moved.delete(moment.who);
    },
    idle(frame) {
      watch(frame);
      const minute = frameMinute(frame), agents = normalizeLiveFrame(frame)?.agents ?? [];
      if (minute === undefined) return false;
      return cast.every(id => !onTheWay(agents.find(a => a.id === id), world) && nextDeparture(world.person(id), minute) > SLOW_LEAD);
    },
    reset() { cast = []; last = undefined; interlude = false; for (const set of [told, moved, rode, met]) set.clear(); },
  };
}
