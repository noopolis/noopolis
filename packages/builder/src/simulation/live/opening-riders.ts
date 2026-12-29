// Carries the people who were under way when the session opened (opening-day.ts) to the place they reach next. They
// sit in the vehicles of the first frame and leave them at their own stops, and count as travelling until they are
// there. The world itself holds them at that place already, so nobody counts twice. All of it follows from the
// opening and the vehicles' own stops: no draw and no clock of its own.
import type { UnderWay } from "./live-motion-types.ts";
import { lineLoop } from "./opening-ways.ts";
import type { SimBody, SimEvent, SimSample } from "./live-types.ts";

interface Rider { id: string; alight: string }
interface Waiting { at: number; people: number; cohort: string; alight: string; due: UnderWay["rides"][number]["due"] | undefined }
export type OpeningRiders = (sample: SimSample, events?: SimEvent[]) => SimSample;

/** A sample from before the crowd came in, as the visitor saw it: without anybody or anything of the crowd. */
function withoutCrowd(sample: SimSample, crowd: ReadonlySet<string>): SimSample {
  const others = (id: string): boolean => !crowd.has(id.slice(0, id.indexOf(".")));
  const rest = { ...sample };
  delete rest.crowd;
  delete rest.flows;
  return { ...rest, occupancy: Object.fromEntries(Object.entries(sample.occupancy).map(([place, ids]) => [place, ids.filter(others)])),
    transit: sample.transit.filter((trip) => others(trip.agent)),
    ...(sample.bodies && { bodies: sample.bodies.map((body) => body.passengers ? { ...body, passengers: body.passengers.filter(others) } : body) }) };
}

export function openingRiders({ walks, rides, lines, counts, late }: UnderWay): OpeningRiders {
  const opens = late?.opens ?? 0, unseen = new Set(late?.cohorts);
  const cars = new Map<string, Rider[]>(), next = new Map<string, number>();
  const last = Math.max(0, ...Object.values(walks).map((list) => list.at(-1)![1]));
  // Who comes to a stop later, by line and stop, in the order they come.
  const stops = new Map<string, Waiting[]>();
  for (const { at, line, board, people, cohort, alight, due } of rides) if (at !== undefined) {
    const key = line + "|" + board, list = stops.get(key);
    if (list) list.push({ at, people, cohort, alight, due }); else stops.set(key, [{ at, people, cohort, alight, due }]);
  }
  for (const list of stops.values()) list.sort((a, b) => a.at - b.at);
  let seated = false;

  const member = (cohort: string): string => {
    const index = next.get(cohort) ?? 0;
    next.set(cohort, (index + 1) % counts[cohort]!);
    return cohort + "." + index;
  };
  /** Shares each line's riders out over its vehicles on the stretch between their stops. */
  function seat(bodies: readonly SimBody[]): void {
    seated = true;
    for (const [id, line] of Object.entries(lines)) {
      const running = bodies.filter((body) => body.service === id), loop = lineLoop(line), index = new Map(line.stops.map((stop, i) => [stop.id, i]));
      let tick = 0;
      const leaves = line.stops.map((stop) => { tick += stop.dwell_ticks; const at = tick; tick += stop.travel_ticks; return at; });
      const places = running.map((body) => {
        const at = index.get(body.stop ?? body.nextStop ?? "") ?? 0, before = (at + line.stops.length - 1) % line.stops.length;
        // Ticks since the round's first stop: at a stop with everybody aboard, or on the way to the next one.
        return body.stop !== undefined ? leaves[at]! : leaves[before]! + line.stops[before]!.travel_ticks * (typeof body.progress === "number" ? body.progress : 0);
      });
      let owed = 0;
      for (const { cohort, line: own, board, alight, people, at } of rides) {
        if (own !== id || at !== undefined) continue;
        const from = leaves[index.get(board)!]!, long = (leaves[index.get(alight)!]! - line.stops[index.get(alight)!]!.dwell_ticks - from + loop) % loop || loop;
        // How far each vehicle still has to go to the stop they came from: none for the ones on the stretch now.
        const far = places.map((place) => (place - from + loop) % loop < long ? 0 : (from - place + loop) % loop);
        const near = running.map((_, n) => n).sort((a, b) => far[a]! - far[b]! || a - b), stretch = Math.max(1, far.filter((ticks) => !ticks).length);
        let left = owed + people;
        // Shared over the vehicles on the stretch. What they have no room for sits in the next one to come.
        for (const share of [Math.ceil(left / stretch), Infinity]) for (const n of near) {
          const body = running[n]!, riders = cars.get(body.id) ?? [], room = (line.capacity ?? Infinity) - (body.passengers?.length ?? 0);
          for (let some = share; some > 0 && left >= 1 && riders.length < room; some--, left--) riders.push({ id: member(cohort), alight });
          if (riders.length) cars.set(body.id, riders);
        }
        owed = left % 1;
      }
    }
  }

  /** Who gets off and on where a vehicle stands. */
  function call(body: SimBody, tick: number, now: number, events: SimEvent[]): void {
    const riders = cars.get(body.id) ?? [], staying = riders.filter((rider) => rider.alight !== body.stop), waiting = stops.get(body.service + "|" + body.stop) ?? [];
    const event = (kind: string, actor: string): void => void events.push({ kind, actor, payload: { tick: now, body: body.id, stop: body.stop!, service: body.service } });
    for (const rider of riders) if (rider.alight === body.stop) event("service.alighted", rider.id);
    let room = (lines[body.service!]?.capacity ?? Infinity) - (body.passengers?.length ?? 0) - staying.length, came = 0;
    for (; came < waiting.length && waiting[came]!.at <= tick; came++) {
      const group = waiting[came]!;
      for (; group.people >= .5 && room > 0; group.people--, room--) {
        staying.push({ id: member(group.cohort), alight: group.alight });
        event("service.boarded", staying.at(-1)!.id);
      }
      if (group.people >= .5) break;
    }
    waiting.splice(0, came);
    if (staying.length) cars.set(body.id, staying); else cars.delete(body.id);
  }

  /** The sample with these people in it. On a step, their getting off and on joins its `events`. */
  const carry: OpeningRiders = (sample, events) => {
    const tick = sample.tick - opens;
    if (!seated) seat(sample.bodies ?? []);
    if (tick > last && !cars.size && ![...stops.values()].some((list) => list.length)) return sample;
    const bodies = (sample.bodies ?? []).map((body) => {
      if (events && body.stop !== undefined && body.service) call(body, tick, sample.tick, events);
      const riders = cars.get(body.id);
      return body.passengers && riders ? { ...body, passengers: [...body.passengers, ...riders.map((rider) => rider.id)].sort() } : body;
    });
    if (!sample.crowd) return { ...sample, bodies };
    const at = { ...sample.crowd.at };
    let travelling = sample.crowd.travelling;
    const late: Record<string, number> = {};
    for (const list of stops.values()) for (const { due, people } of list) if (due && due.until <= tick) late[due.place] = (late[due.place] ?? 0) + people;
    for (const [place, list] of Object.entries(walks)) {
      const people = (late[place] ?? 0) + list.reduce((sum, [from, until, count]) => from <= tick && tick < until ? sum + count : sum, 0), moved = Math.min(at[place] ?? 0, Math.round(people));
      if (moved <= 0) continue;
      at[place] = at[place]! - moved;
      if (!at[place]) delete at[place];
      travelling += moved;
    }
    return { ...sample, bodies, crowd: { ...sample.crowd, at, travelling } };
  };
  return (sample, events) => {
    const seen = sample.tick < opens ? sample : carry(sample, events);
    if (!late || sample.tick >= late.shown) return seen;
    if (events) for (let i = events.length - 1; i >= 0; i--) if (unseen.has(events[i]!.actor?.split(".")[0] ?? "")) events.splice(i, 1);
    return withoutCrowd(seen, unseen);
  };
}
