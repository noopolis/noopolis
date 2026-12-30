// Where a crowd's day has brought it by the minute a session opens. Each cohort is followed as a few dozen packets of
// people from goal to goal by the engine's own rules: a goal opens at its time or when the stay before it ends, is
// given up some time after its deadline, and people set off when the trip still gets them there. A packet costs a
// handful of steps, one for each trip and ride, so the hours themselves are never run.
import type { LiveWorld } from "./live-routines.ts";
import { lineLoop, linesOf, linesRunning, type Way } from "./opening-ways.ts";

export type Places = Readonly<Record<string, number>>;
export type Window = readonly [number, number];
/** One goal of a day, its times in ticks since the day began. */
export interface DayGoal { at: string | Places; by?: Window | undefined; opens?: Window | undefined; stay: Window; early?: number | undefined; giveUp: number; takes?: number | undefined; today: boolean }
export interface DayCohort {
  id: string; people: number; start: string; anchors: Readonly<Record<string, Places>>; goals: DayGoal[]; margin: Window; planner: boolean;
  /** The part of the time on foot its trips take. */
  pace: number;
  way: (from: string, to: string, without?: string) => Way | undefined;
  /** A short trip out of these cohort members' day, which the engine sends on its way itself. */
  outing?: true;
}
/** Where a packet is at the opening. `done` marks the goals it has behind it. */
export interface Packet {
  cohort: DayCohort; people: number; place: string; at: string | Places; done: boolean[];
  /** The goal it comes to next, the tick its trip there starts and the tick the goal is given up. */
  next?: { goal: number; to: string; leaves: number; ends: number } | undefined;
  /** On a bike as the session opens: it rides on from the rack at `place` at once. */
  riding?: true | undefined;
  /** Under way to `place`, on foot or in a vehicle, until this tick. */
  until?: number | undefined;
  ride?: { line: string; board: string; alight: string } | undefined;
  /** The vehicles the rest of that way takes, and from which tick on they wait for each. */
  rides?: LaterRide[] | undefined;
  /** An outing not over at the opening: when its people are due out there, how long before that they leave, when they
   *  are still under way, and the vehicles they will take from which tick on. */
  out?: { due: number; lead: number; spans: Window[]; rides: LaterRide[] } | undefined;
}

type LaterRide = NonNullable<Packet["ride"]> & { at: number };

/** The hour a day starts from, when nearly everybody is at home. */
export const DAY_START = 4 * 60;
const PACKETS = 12000, FEWEST = 36, MOST = 480;
const STEP = 20; // Room in the vehicles is counted in steps of this many ticks.
const PATIENCE = 1800; // Seconds: people who have waited this long look for another way.

interface Walker extends Packet {
  home: string; time: number; since?: number | undefined; n: number; draws: number; wait: number;
  goals: { opens: number | undefined; by: number | undefined; ends?: number; open: boolean; to: string }[];
  trip?: { goal: number; way: Way; ride: number } | undefined;
  /** The place the trip on foot or on a bike began at. */
  from?: string | undefined;
}

/** An even spread over [0, 1) by packet and by question, the same on every run. */
const ROOTS = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71].map((prime) => Math.sqrt(prime) % 1);
const spread = (n: number, question: number): number => ((n + 1) * ROOTS[question % ROOTS.length]! + question * .37) % 1;
const within = ([low, high]: Window, part: number): number => low + (high - low) * part;
export function pick(places: Places, part: number): string {
  let left = part, last = "";
  for (const [place, share] of Object.entries(places)) { last = place; if ((left -= share) < 0) break; }
  return last;
}

/** The bike rack nearest to the point `part` of the way between two places. */
function racksBetween(world: LiveWorld): (from: string, to: string, part: number) => string | undefined {
  const places = world.places ?? {}, spot = (id: string): readonly number[] | undefined => world.navigation?.nodes[places[id]?.at as number];
  let racks: [string, readonly number[]][] | undefined;
  return (from, to, part) => {
    const a = spot(from), b = spot(to);
    if (!a || !b) return undefined;
    racks ??= Object.keys(places).filter((id) => places[id]!.classes?.includes("bike_parking")).flatMap((id) => spot(id) ? [[id, spot(id)!]] : []);
    const x = a[0]! + (b[0]! - a[0]!) * part, z = a[2]! + (b[2]! - a[2]!) * part;
    let best: string | undefined, nearest = Infinity;
    for (const [id, at] of racks) { const away = Math.hypot(at[0]! - x, at[2]! - z); if (away < nearest) { nearest = away; best = id; } }
    return best === to ? undefined : best;
  };
}

export function followDay(world: LiveWorld, cohorts: readonly DayCohort[], now: number, secondsPerTick: number, legacyOpening = false): Packet[] {
  const total = cohorts.reduce((sum, cohort) => sum + cohort.people, 0), patience = PATIENCE / secondsPerTick;
  const room = seats(world, now), pavement = walkers(world, secondsPerTick), onTheWay = racksBetween(world), queue = new Heap(), all: Walker[] = [];
  for (const cohort of cohorts) {
    const count = Math.min(cohort.people, MOST, Math.max(cohort.outing ? FEWEST / 3 : FEWEST, Math.ceil(cohort.people / total * PACKETS)));
    for (let n = 0; n < count; n++) {
      const own: Record<string, string> = {}, draw = (question: number): number => spread(n, question);
      Object.keys(cohort.anchors).forEach((name, i) => { own[name] = pick(cohort.anchors[name]!, draw(i)); });
      const base = Object.keys(cohort.anchors).length + 1;
      const home = own[cohort.start] ?? cohort.start;
      all.push({ cohort, people: cohort.people / count, n, home, place: home, at: cohort.start, time: 0, draws: base + 4 * cohort.goals.length,
        wait: within(cohort.margin, draw(base - 1)), done: cohort.goals.map((goal) => !goal.today),
        goals: cohort.goals.map((goal, i) => ({ open: false, opens: goal.opens && within(goal.opens, draw(base + 4 * i)), by: goal.by && within(goal.by, draw(base + 4 * i + 1)),
          to: typeof goal.at === "string" ? own[goal.at] ?? goal.at : pick(goal.at, draw(base + 4 * i + 2)) })) });
    }
  }
  for (const walker of all) queue.push(walker);

  /** Opens, meets and gives up goals at `walker.time`, and says when that can change next. */
  function agenda(walker: Walker, here: string | undefined): number {
    const { cohort, goals, done, time } = walker;
    let next = Infinity, ended: number | undefined = 0; // The first goal of the day opens as the day begins.
    for (const [i, goal] of goals.entries()) {
      if (!cohort.goals[i]!.today) continue;
      if (!done[i]) {
        goal.opens ??= ended;
        if (goal.opens !== undefined) {
          const gone = (goal.by ?? goal.opens) + cohort.goals[i]!.giveUp;
          if (time >= goal.opens) {
            goal.open = true;
            if (here === goal.to) finish(walker, i, time);
            else if (time >= gone) { done[i] = true; goal.ends = time; }
            else next = Math.min(next, gone);
          } else next = Math.min(next, goal.opens);
        }
      }
      ended = goal.ends;
    }
    return next;
  }
  function finish(walker: Walker, i: number, time: number): void {
    walker.done[i] = true;
    walker.at = walker.cohort.goals[i]!.at;
    walker.goals[i]!.ends = time + within(walker.cohort.goals[i]!.stay, spread(walker.n, walker.draws - 4 * (walker.goals.length - i) + 3));
  }
  /** The goal with the nearest time that is somewhere else, and when to set off for it. */
  function decide(walker: Walker, without?: string): void {
    const { cohort, place } = walker, change = agenda(walker, place);
    let goal = -1, soonest = Infinity;
    for (const [i, { opens, by, to }] of walker.goals.entries()) {
      if (walker.done[i] || opens === undefined || to === place || (by ?? opens) >= soonest) continue;
      goal = i;
      soonest = by ?? opens;
    }
    walker.next = undefined;
    if (goal < 0) { if (change < Infinity) { walker.time = change; queue.push(walker); } return; }
    const { opens, by, to } = walker.goals[goal]!, rule = cohort.goals[goal]!, way = cohort.way(place, to, without);
    if (!way) { // No way there now: they look again when their day changes.
      if (change < Infinity) { walker.time = Math.max(walker.time + 1, change); queue.push(walker); }
      return;
    }
    const takes = (cohort.planner ? undefined : rule.takes) ?? way.ticks;
    const timed = by === undefined ? 0 : by - takes - Math.min(walker.wait, rule.early ?? Infinity), leaves = Math.max(opens!, timed);
    walker.next = { goal, to, leaves, ends: (by ?? opens!) + rule.giveUp };
    if (leaves > walker.time) { walker.time = Math.min(leaves, change); queue.push(walker); return; }
    const onFoot = way.rides[0]?.walk ?? way.walk;
    if (onFoot > 0 && (legacyOpening || !cohort.id.endsWith("-riders")) && !pavement(walker.time, onFoot, walker.people)) {
      walker.time += (300 + 420 * spread(walker.n, walker.draws + goal)) / secondsPerTick; // They try again soon.
      queue.push(walker);
      return;
    }
    walker.trip = { goal, way, ride: 0 };
    onwards(walker, walker.time);
  }
  /** Sends a packet to its next stop, or on foot to the end of its trip. */
  function onwards(walker: Walker, time: number, ride?: Packet["ride"]): void {
    const { way, ride: at, goal } = walker.trip!, step = way.rides[at], arrives = time + (step?.walk ?? way.walk) * walker.cohort.pace;
    walker.from = walker.place;
    walker.place = step?.from ?? walker.goals[goal]!.to;
    walker.until = arrives;
    walker.ride = ride;
    walker.time = arrives + (step?.access ?? 0);
    queue.push(walker);
  }
  function arrive(walker: Walker): void {
    const { goals, cohort, time, place } = walker;
    walker.trip = undefined;
    agenda(walker, undefined);
    let met = -1;
    for (const [i, { open, to, by, opens }] of goals.entries())
      if (open && !walker.done[i] && to === place && (met < 0 || (by ?? opens!) < (goals[met]!.by ?? goals[met]!.opens!))) met = i;
    if (met >= 0) finish(walker, met, time); else if (cohort.goals.length) walker.at = { [place]: 1 };
  }
  /** Seats as many of a packet as the vehicles of these minutes have room for. The rest wait on, as a packet of their own. */
  function board(walker: Walker): void {
    const trip = walker.trip!, { way, ride: at } = trip, step = way.rides[at]!;
    const { cohort } = walker;
    let part = spread(walker.n, walker.draws + 2 * at + 5), line = step.lines[0]!;
    for (line of step.lines) if ((part -= line.share) < 0) break;
    if (walker.since === undefined) {
      walker.since = walker.time;
      walker.until = undefined;
      walker.time += step.gap * spread(walker.n, walker.draws + 2 * at + 6);
      if (walker.time > now) return;
    }
    const { seated, boards, stands } = room(line.line, line.board, line.alight, walker.time, walker.people);
    if (seated < walker.people) {
      const rest: Walker = { ...walker, people: walker.people - seated, done: [...walker.done], goals: walker.goals.map((goal) => ({ ...goal })), trip: { ...walker.trip! },
        time: (Math.floor(walker.time / STEP) + 1) * STEP };
      if (seated > 0) all.push(rest); else Object.assign(walker, rest);
      const waits = seated > 0 ? rest : walker;
      if (waits.time < waits.since! + patience) queue.push(waits);
      else { // Nobody waits for ever: another way, on foot if there is no other.
        Object.assign(waits, { time: waits.since! + patience, since: undefined, trip: undefined, at: { [waits.place]: 1 } });
        if (waits.time < now) decide(waits, cohort.planner ? way.mode : line.line); else waits.trip = { ...trip };
      }
      if (seated <= 0) return;
    }
    walker.people = seated;
    if (boards - stands >= now) return; // Still at the stop when the session opens.
    const out = boards + step.travel, exit = out + step.exit;
    walker.since = undefined;
    walker.trip!.ride++;
    if (exit < now && boards < now) return onwards(walker, exit);
    // In the vehicle, or on the way out of the stop: the trip goes on from the place it leads to.
    const last = at + 1 === way.rides.length;
    walker.place = last ? walker.goals[walker.trip!.goal]!.to : step.to;
    walker.until = exit + (last ? way.walk : 0);
    walker.ride = out > now ? line : undefined;
  }

  for (let walker = queue.pop(); walker; walker = queue.pop()) {
    if (walker.time >= now) continue; // Everything of it that has happened, has.
    const trip = walker.trip;
    if (!trip) decide(walker);
    else if (trip.way.rides[trip.ride]) board(walker);
    else { arrive(walker); decide(walker); }
  }
  return all.map((walker): Packet => {
    const { cohort, people, place, at, done, trip, until, ride, next } = walker, way = until !== undefined && until > now;
    if (cohort.outing) return { cohort, people, place, at, done, ...(way && { until }), ride, out: outing(walker) };
    // Who is on a bike as the session opens rides on from the rack nearest to where their trip has brought them.
    const rack = !legacyOpening && trip && way && next && walker.from && cohort.id.endsWith("-riders") ? onTheWay(walker.from, next.to, 1 - (until - now) / (trip.way.walk * cohort.pace)) : undefined;
    if (rack) return { cohort, people, place: rack, at: { [rack]: 1 }, done, riding: true, next: { ...next!, leaves: now } };
    // Who is on the last stretch counts as there: only the count of people under way still knows.
    const there = trip && way && place === walker.goals[trip.goal]!.to;
    // Everybody else on the way does the rest of it from here: walking on, or waiting at a stop since before.
    if (trip && !there && (way || walker.since !== undefined)) {
      const rides: LaterRide[] = [], [, ends] = follow(walker, trip.way, way ? until : now, rides, trip.ride, !way);
      finish(walker, trip.goal, ends);
      walker.place = walker.goals[trip.goal]!.to;
      agenda(Object.assign(walker, { time: ends }), undefined);
      const goal = walker.goals.findIndex((one, i) => !walker.done[i] && one.opens !== undefined);
      return { cohort, people, place: walker.place, at: walker.at, done, until: ends, ride, rides, next: goal < 0 ? undefined : upcoming(walker, goal) };
    }
    if (there) { finish(walker, trip.goal, until); agenda(Object.assign(walker, { time: until }), undefined); }
    if (there || !trip && !next) {
      const goal = walker.goals.findIndex((one, i) => !walker.done[i] && one.opens !== undefined);
      return { cohort, people, place, at: there ? walker.at : at, done, ...(way && { until, ride }), next: goal < 0 ? undefined : upcoming(walker, goal) };
    }
    const from = trip ? Math.max(now, way ? until : now) : Math.max(now, next!.leaves);
    return { cohort, people, place, at: trip ? { [place]: 1 } : at, done, ...(way && { until, ride }), next: { ...next!, leaves: from } };
  });

  /** Follows a way, or one already begun on from ride `first` (`waiting` at its stop, or walking there), adds what it
   *  rides to `rides` and gives when it starts and ends. */
  function follow(walker: Walker, way: Way, from: number, rides: LaterRide[], first?: number, waiting = false): Window {
    let tick = from;
    for (const [n, ride] of way.rides.slice(first ?? 0).entries()) {
      let part = spread(walker.n, walker.draws + 5), line = ride.lines[0]!;
      for (line of ride.lines) if ((part -= line.share) < 0) break;
      rides.push({ line: line.line, board: line.board, alight: line.alight, at: tick += waiting && !n ? 0 : ride.walk + ride.access });
      tick += ride.gap / 2 + ride.travel + ride.exit;
    }
    return [from, Math.max(from, tick + (first === undefined || first < way.rides.length ? way.walk : 0))];
  }
  function outing(walker: Walker): Packet["out"] {
    const { cohort, home, goals: [out], done, trip, until = now, next } = walker, stay = cohort.goals[0]!.stay[0], due = out!.by!;
    const there = cohort.way(home, out!.to), returns = cohort.way(out!.to, home), spans: Window[] = [], rides: NonNullable<Packet["out"]>["rides"] = [];
    if (!there || !returns || done[1] && until <= now) return undefined;
    const go = (way: Way, from: number, first?: number): number => {
      spans.push(follow(walker, way, from, rides, first));
      return spans.at(-1)![1];
    };
    if (trip) {
      const ends = go(trip.way, Math.max(until, now), trip.ride);
      spans[0] = [now, ends];
      if (trip.goal === 0) go(returns, ends + stay);
    } else if (done[1]) spans.push([now, until]);
    else if (done[0]) {
      if (walker.place === home) return undefined; // Given up: they never left.
      go(returns, Math.max(now, out!.ends ?? now));
    }
    else go(returns, go(there, Math.max(now, next?.leaves ?? due - there.ticks)) + stay);
    return { due, lead: there.ticks + walker.wait, spans, rides };
  }
  function upcoming(walker: Walker, i: number): NonNullable<Packet["next"]> {
    const { opens, by, to } = walker.goals[i]!, rule = walker.cohort.goals[i]!;
    const takes = rule.takes ?? walker.cohort.way(walker.place, to)?.ticks ?? 0;
    return { goal: i, to, leaves: Math.max(opens!, by === undefined ? 0 : by - takes - Math.min(walker.wait, rule.early ?? Infinity)), ends: (by ?? opens!) + rule.giveUp };
  }
}

/** Seats at every stop in time: the vehicles that pass in one step have so many places, and whoever rides on keeps
 *  one at every stop up to their own. Gives how many of `people` board in the step of `tick`, when
 *  their vehicle leaves and how long it stands there with them in it. */
function seats(world: LiveWorld, now: number): (line: string, board: string, alight: string, tick: number, people: number) => { seated: number; boards: number; stands: number } {
  const services = linesOf(world), running = linesRunning(world);
  const steps = Math.ceil(now / STEP) + 1;
  const lines = new Map(Object.entries(services).map(([id, line]) => {
    let tick = 0;
    const at = line.stops.map((stop) => { tick += stop.dwell_ticks ?? 0; const leaves = tick; tick += stop.travel_ticks ?? 0; return leaves; });
    return [id, { at, loop: lineLoop(line), index: new Map(line.stops.map((stop, i) => [stop.id, i])),
      places: (line.capacity ?? Infinity) * (running.get(id) ?? 0) * STEP / lineLoop(line), aboard: line.stops.map(() => new Float64Array(steps + 1)) }];
  }));
  return (id, board, alight, tick, people) => {
    const line = lines.get(id)!, from = line.index.get(board)!, to = line.index.get(alight)!, aboard = line.aboard, step = Math.floor(tick / STEP);
    const taken = aboard[from]![step]!, some = Math.min(people, Math.max(0, line.places - taken));
    const stands = services[id]!.stops[from]!.dwell_ticks ?? 0;
    if (some < .5) return { seated: 0, boards: tick, stands };
    for (let stop = from; stop !== to; stop = (stop + 1) % aboard.length) {
      const passes = step + Math.floor(((line.at[stop]! - line.at[from]! + line.loop) % line.loop) / STEP);
      if (passes <= steps) aboard[stop]![passes]! += some;
    }
    return { seated: some, stands, boards: Math.max(tick, STEP * (step + (taken + some / 2) / line.places)) };
  };
}

/** Where a city has counted its walkers by the hour (`flow_demand`), nobody sets off on foot while that many are out. */
function walkers(world: LiveWorld, secondsPerTick: number): (tick: number, ticks: number, people: number) => boolean {
  const most = (world.navigation?.["flow_demand"] as { walkers?: number[] } | undefined)?.walkers, back = new Map<number, number>();
  let out = 0, step = 0;
  return (tick, ticks, people) => {
    if (!most) return true;
    for (; step <= tick / STEP; step++) out -= back.get(step) ?? 0;
    const hour = (DAY_START + tick * secondsPerTick / 60) / 60, now = most[Math.floor(hour) % 24]!, next = most[Math.floor(hour + 1) % 24]!;
    if (out + people / 2 > now - Math.max(0, now - next) * Math.max(0, (hour % 1 - .75) * 4)) return false;
    out += people;
    const until = Math.max(step, Math.ceil((tick + ticks) / STEP));
    back.set(until, (back.get(until) ?? 0) + people);
    return true;
  };
}

/** The packets by the time of their next step. At a stop, who came first is first. */
class Heap {
  private readonly items: { walker: Walker; time: number; since: number; order: number }[] = [];
  private order = 0;
  private before(a: number, b: number): boolean {
    const x = this.items[a]!, y = this.items[b]!;
    return x.time < y.time || x.time === y.time && (x.since < y.since || x.since === y.since && x.order < y.order);
  }
  private swap(a: number, b: number): void { [this.items[a], this.items[b]] = [this.items[b]!, this.items[a]!]; }
  push(walker: Walker): void {
    let at = this.items.push({ walker, time: walker.time, since: walker.since ?? walker.time, order: this.order++ }) - 1;
    for (let up = (at - 1) >> 1; at > 0 && this.before(at, up); at = up, up = (at - 1) >> 1) this.swap(at, up);
  }
  pop(): Walker | undefined {
    const top = this.items[0], last = this.items.pop();
    if (!top || !last) return undefined;
    if (this.items.length) this.items[0] = last;
    for (let at = 0; ;) {
      const left = 2 * at + 1, right = left + 1;
      let least = at;
      if (left < this.items.length && this.before(left, least)) least = left;
      if (right < this.items.length && this.before(right, least)) least = right;
      if (least === at) return top.walker;
      this.swap(at, least);
      at = least;
    }
  }
}
