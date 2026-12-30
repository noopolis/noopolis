// A session that opens in the middle of a day opens on a day that has already run. The crowd's day is a list of
// goals with their times, so where everybody is by the opening minute follows from the list (opening-trips.ts). Here
// each cohort splits into the people who have come equally far, each part starting where its day has brought it with
// the goals it still has. People on foot or in a vehicle start at the place they reach next, and opening-riders.ts
// carries them there. People waiting at a stop start at the stop.
import type { SimCohort, SimOuting } from "@noopolis/model";
import type { LiveWorld } from "./live-routines.ts";
import type { UnderWay } from "./live-motion-types.ts";
import type { SessionSettings } from "./live-types.ts";
import { DAY_START, followDay, type DayCohort, type Packet, type Places, type Window } from "./opening-trips.ts";
import { linesOf, openingWays } from "./opening-ways.ts";

const DAY = 1440;
// The engine gives a goal this long when the goal says nothing (goal-time.ts).
const GIVE_UP = 60;
// Minutes: hardly any walk through a city takes longer.
const LONGEST = 120;
// Minutes in which a street that keeps its own count of walkers (`flow_demand`) fills up after the opening.
const FILLS = 10;

type Goal = Record<string, unknown>;

const minutes = (value: unknown): number => {
  const [, amount, unit] = /^([\d.]+)(ms|s|m|h)$/.exec(String(value)) ?? [];
  return Number(amount ?? 0) * (unit === "h" ? 60 : unit === "m" ? 1 : unit === "s" ? 1 / 60 : 0);
};
const clock = (value: unknown): number => {
  const [hours = 0, mins = 0] = String(value).split(":").map(Number);
  return hours * 60 + mins;
};
/** What `goal` needs so that nobody sets off for it before the crowd comes in, `wait` minutes after the session's start.
 *  One without a time of its own comes after the goal before it. */
const notBefore = (goal: Goal, wait: number): Goal =>
  wait && goal["not_before"] === undefined && (windowOf(goal["by"])?.[0] ?? DAY) < wait + LONGEST ? { ...goal, not_before: written(wait) } : goal;
/** A goal that is over for today: it comes again tomorrow, also when its time falls before the crowd comes in. */
function tomorrow(goal: Goal): Goal {
  const { every, on } = (goal["days"] ?? { every: 7, on: [0, 1, 2, 3, 4, 5, 6] }) as { every: number; on: number[] };
  return { ...goal, days: { every: every * 2, on: [...on, ...on.map((day) => day + every)].filter((day) => day > 0) } };
}
const written = (minute: number): string => {
  const whole = Math.min(DAY - 1, Math.max(0, Math.round(minute)));
  return String(Math.floor(whole / 60)).padStart(2, "0") + ":" + String(whole % 60).padStart(2, "0");
};
function windowOf(value: unknown, read = clock): Window | undefined {
  if (value === undefined) return undefined;
  const spread = value as { uniform?: unknown[]; normal?: unknown[] };
  if (Array.isArray(spread.uniform)) return [read(spread.uniform[0]), read(spread.uniform[1])];
  if (!Array.isArray(spread.normal)) return [read(value), read(value)];
  // An even spread as wide as the bell: the same mean and the same deviation.
  const mean = read(spread.normal[0]), wide = minutes(spread.normal[1]) * Math.sqrt(3);
  return [mean - wide, mean + wide];
}
const writtenWindow = ([low, high]: Window): unknown => {
  const from = written(low), to = written(Math.max(low, high));
  return from === to ? from : { uniform: [from, to] };
};
function groupBy<T, K>(items: Iterable<T>, key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) { const own = key(item), list = groups.get(own); if (list) list.push(item); else groups.set(own, [item]); }
  return groups;
}
const middle = (window: Window | undefined): number => window ? (window[0] + window[1]) / 2 : 0;

function shares(places: string[] | Places): Places {
  const entries = Array.isArray(places) ? places.map((place): [string, number] => [place, 1]) : Object.entries(places);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0) || 1, out: Record<string, number> = {};
  for (const [place, weight] of entries) out[place] = (out[place] ?? 0) + weight / total;
  return out;
}

/** A cohort's day in ticks, as opening-trips.ts follows it. */
function dayOf(world: LiveWorld, id: string, cohort: SimCohort, ways: ReturnType<typeof openingWays>, perTick: number, legacyOpening: boolean): DayCohort {
  const policy = world.policies?.[cohort.policy ?? ""] as { estimate?: string; modes?: Record<string, number> } | undefined;
  const ridden = !legacyOpening && id.endsWith("-riders") ? world.movement_profiles?.[world.access?.[cohort.access as string]?.profile ?? ""]?.speed : undefined;
  const drawn = middle(windowOf(cohort.params?.["walk_speed"], Number)) || world.movement?.walk_speed || .536;
  const travel = { walkSpeed: Math.round(drawn * 100) / 100, modes: policy?.modes ?? {}, planner: policy?.estimate === "planner" };
  // Riders set off as early as on foot, as the engine sends them, and cross the city at the pace of their bike.
  const pace = ridden ? Math.min(1, travel.walkSpeed / ridden) : 1;
  const ticks = (window: Window | undefined): Window | undefined => window && [window[0] / perTick, window[1] / perTick];
  const span = (value: unknown): Window => ticks(windowOf(value, minutes)) ?? [0, 0];
  return {
    id, pace, people: cohort.count!, start: cohort.start as string, margin: span(cohort.params?.["margin"]), planner: travel.planner,
    anchors: Object.fromEntries(Object.entries(cohort.anchors ?? {}).map(([name, places]) => [name, shares(places as string[] | Places)])),
    way: (from, to, without) => ways(from, to, travel, without),
    goals: cohort.goals!.map((goal) => {
      const on = (goal["days"] as { on?: number[] } | undefined)?.on, about = goal["takes"] as string | { about: string } | undefined;
      return {
        at: typeof goal["at"] === "string" ? goal["at"] : shares(goal["at"] as string[] | Places), today: !on || on.includes(0),
        by: ticks(windowOf(goal["by"])), opens: ticks(windowOf(goal["not_before"])), stay: span(goal["stay"]),
        early: goal["early"] === undefined ? undefined : minutes(goal["early"]) / perTick,
        giveUp: (goal["give_up"] === undefined ? GIVE_UP : minutes(goal["give_up"])) / perTick,
        takes: about === undefined ? undefined : minutes(typeof about === "string" ? about : about.about) / perTick,
      };
    }),
  };
}

/** The outings without those whose people are due out there before the crowd comes in or in the first `lead` minutes after. */
function laterOutings(outings: readonly SimOuting[], now: number, lead: number, wait: number): SimOuting[] {
  return outings.flatMap((outing) => {
    const wide = outing.spread_minutes, mid = (clock(outing.at) - DAY_START - now + 2 * DAY + DAY / 2) % DAY - DAY / 2; // Minutes from the opening.
    const parts: Window[] = [[mid - wide, Math.min(-wait, mid + wide)], [Math.max(lead, mid - wide), mid + wide]];
    if (mid - wide >= lead || mid + wide <= -wait || !wide) return [outing];
    return parts.filter(([from, until]) => until - from >= 1).map(([from, until], n) => ({ ...outing, id: outing.id + "-" + n, share: outing.share * (until - from) / (2 * wide),
      at: written(((from + until) / 2 + now + DAY_START + DAY) % DAY), spread_minutes: Math.round((until - from) / 2) }));
  });
}
/** The errands and lunches a share of each cohort goes out for around the opening, between where its day starts and its
 *  first other place. */
function outingsOf(world: LiveWorld, day: DayCohort, now: number, perTick: number): DayCohort[] {
  const away = day.goals.find((goal) => goal.today && goal.at !== day.start)?.at;
  if (away === undefined) return [];
  const near = ({ at, spread_minutes: wide, stay_minutes: stay }: SimOuting): boolean => {
    const mid = (clock(at) - DAY_START + DAY) % DAY;
    return mid - wide - LONGEST < now && now < mid + wide + stay + LONGEST;
  };
  return (world.navigation?.outings ?? []).filter(near).map(({ share, at, spread_minutes: wide, stay_minutes: stay, from }): DayCohort => {
    const mid = (clock(at) - DAY_START + DAY) % DAY, back = from === "away", home = { [day.start]: 1 };
    const anchors = { ...day.anchors, ...(!day.anchors[day.start] && { [day.start]: home }), ...(typeof away !== "string" && { away }) }, there = typeof away === "string" ? away : "away";
    const [start, to] = back ? [there, day.start] : [day.start, there], rule = { giveUp: 60 / perTick, today: true };
    return { ...day, id: day.id, outing: true, people: day.people * share, start, anchors,
      goals: [{ ...rule, at: to, by: [(mid - wide) / perTick, (mid + wide) / perTick], stay: [stay / perTick, stay / perTick] }, { ...rule, at: start, stay: [0, 0] }] };
  });
}

/**
 * Moves the crowd's day from DAY_START to `startMinute`: `world.cohorts` holds goals timed from DAY_START, and
 * afterwards goals timed from the opening with each cohort split by where its people are. The crowd may come in `wait`
 * minutes after the session's start: its day then stands at that minute, and nobody sets off before. `skip` names the
 * cohorts that keep one start. Returns who is under way and the cohort each part comes from.
 */
export function openDay(world: LiveWorld, startMinute: number, secondsPerTick: number, skip: (id: string) => boolean, wait = 0, legacyOpening = false):
{ underWay?: UnderWay; from: Map<string, string> } {
  const now = (startMinute + wait - DAY_START + DAY) % DAY, perTick = secondsPerTick / 60, nowTick = now / perTick;
  const ways = openingWays(world, secondsPerTick, legacyOpening), from = new Map<string, string>(), cohorts: Record<string, SimCohort> = {}, days: DayCohort[] = [];
  for (const [id, cohort] of Object.entries(world.cohorts ?? {})) {
    if (!cohort.goals?.length || !cohort.start || !cohort.count) cohorts[id] = cohort;
    else if (skip(id)) cohorts[id] = { ...cohort, goals: laterGoals(cohort.goals, now, wait) };
    else days.push(dayOf(world, id, cohort, ways, perTick, legacyOpening));
  }
  const all = [...days, ...days.flatMap((day) => outingsOf(world, day, now, perTick))];
  const packets = followDay(world, all, nowTick, secondsPerTick, legacyOpening);
  const byCohort = groupBy(packets.filter((packet) => !packet.cohort.outing), (packet) => packet.cohort.id);
  const counted = world.navigation?.["flow_demand"] !== undefined;
  const latency = Math.max(0, ...Object.values(world.instruments ?? {})
    .filter((item) => item?.["kind"] === "route_planner")
    .map((item) => minutes(item["latency"] ?? "0m")));
  let walked = 0;
  const walks: UnderWay["walks"] = {}, rides = new Map<string, UnderWay["rides"][number]>();
  for (const [id, packets] of byCohort) {
    const cohort = world.cohorts![id]!, size = cohort.group_size, group = typeof size === "number" ? size : size?.uniform[1] ?? 1;
    // People who have come equally far: the same goals behind them, at the same sort of place, going to the same one.
    const parts = groupBy(packets, ({ at, done, next, until, riding }) => [riding ? "" : typeof at === "string" ? at : Object.keys(at).join(), done.map(Number).join(""),
      next?.goal, riding ? "riding" : next && next.leaves <= Math.max(nowTick, until ?? 0) ? next.to : ""].join("|"));
    const people = (part: Packet[]): number => part.reduce((sum, packet) => sum + packet.people, 0);
    const sized = [...parts.values()].sort((a, b) => people(b) - people(a)), fewest = Math.max(group, cohort.count! / 100);
    const kept = sized.filter((part, n) => n === 0 || people(part) >= (part[0]!.riding ? group : fewest)), folded = sized.filter((part) => !kept.includes(part)).flat();
    let left = cohort.count!;
    for (const [n, part] of [...kept.entries()].reverse()) {
      const name = n ? partName(id, n) : id, count = n ? Math.min(left - group, Math.round(people(part) / cohort.count! * cohort.count!)) : left;
      if (count < group) continue;
      left -= count;
      cohorts[name] = partOf(cohort, part, count, n, now, perTick, wait, !legacyOpening && kept.length === 1 && !folded.length, legacyOpening ? 0 : latency, legacyOpening);
      from.set(name, id);
      for (const packet of part) carry(packet, name);
    }
    for (const packet of folded) if (packet.ride || packet.rides?.length) carry(packet, id);
  }
  function walk(place: string, from: number, until: number, people: number, riding = false): void {
    // Its own walkers take the place of the ones on foot here, a few more each minute.
    const ends = counted && !riding ? Math.min(until, FILLS / perTick * (++walked * .618 % 1)) : until;
    if (ends > from) (walks[place] ??= []).push([Math.floor(from), Math.ceil(ends), people]);
  }
  // The engine sends out the outings whose people leave after the opening. The ones under way by then are carried here.
  const outings = packets.filter((packet) => packet.out), people = outings.reduce((sum, packet) => sum + packet.people, 0) || 1;
  const lead = outings.reduce((sum, packet) => sum + packet.out!.lead * packet.people, 0) / people;
  for (const [n, { people, out, ride, cohort }] of outings.entries()) if (out!.due < nowTick + lead) {
    const own = byCohort.get(cohort.id)!, { place } = own[n % own.length]!; // Where the people of the cohort are by now.
    for (const [leaves, until] of out!.spans) walk(place, leaves - nowTick, until - nowTick, people, out!.rides.length > 0 || ride !== undefined);
    if (ride) sit(ride, people, cohort.id);
    for (const later of out!.rides) waitFor(later, people, cohort.id);
  }
  if (outings.length) world.navigation!.outings = laterOutings(world.navigation!.outings!, now, lead * perTick, wait);
  // The engine reads an outing between the place a cohort starts from and its next one. Once most people are out for the
  // day they start from work, and lunch out from work goes from the start and no longer from the place after it.
  let away = 0;
  for (const own of byCohort.values()) for (const packet of own) away += (packet.at === packet.cohort.start ? -1 : 1) * packet.people;
  if (away > 0 && world.navigation?.outings) world.navigation.outings = world.navigation.outings.map(({ from, ...outing }) => ({ ...outing, ...(from !== "away" && { from: "away" as const }) }));
  function carry({ until, ride, rides, place, people }: Packet, cohort: string): void {
    if (until === undefined || until <= nowTick) return;
    walk(place, 0, until - nowTick, people, ride !== undefined || !!rides?.length);
    if (ride) sit(ride, people, cohort);
    for (const [n, later] of (rides ?? []).entries()) waitFor(later, people, cohort, n ? undefined : { place, until: tickOf(until) });
  }
  function tickOf(tick: number): number { return Math.max(0, Math.round((tick - nowTick) / 4) * 4); }
  function waitFor({ at, ...ride }: NonNullable<Packet["rides"]>[number], people: number, cohort: string, due?: { place: string; until: number }): void {
    sit(ride, people, cohort, { at: tickOf(at), ...(due && { due }) });
  }
  function sit({ line, board, alight }: NonNullable<Packet["ride"]>, people: number, cohort: string, later: Pick<UnderWay["rides"][number], "at" | "due"> = {}): void {
    const key = [cohort, line, board, alight, later.at, later.due?.place, later.due?.until].join("|"), kept = rides.get(key);
    if (kept) kept.people += people; else rides.set(key, { cohort, line, board, alight, people, ...later });
  }
  world.cohorts = Object.fromEntries(Object.entries(cohorts).sort(([a], [b]) => a < b ? -1 : 1));
  if (!Object.keys(walks).length) return { from };
  for (const [place, list] of Object.entries(walks)) {
    const due = new Map<string, [number, number, number]>();
    for (const [first, until, people] of list) {
      const key = first + "|" + until, same = due.get(key);
      if (same) same[2] += people; else due.set(key, [first, until, people]);
    }
    walks[place] = [...due.values()].sort((a, b) => a[1] - b[1]).map(([first, until, people]) => [first, until, Math.round(people * 10) / 10]);
  }
  const lines: UnderWay["lines"] = {}, counts: UnderWay["counts"] = {}, services = linesOf(world);
  const seated = [...rides.values()].map((ride) => ({ ...ride, people: Math.round(ride.people * 10) / 10 }));
  for (const { line, cohort } of seated) {
    lines[line] ??= { stops: services[line]!.stops.map(({ id, travel_ticks = 0, dwell_ticks = 0 }) => ({ id, travel_ticks, dwell_ticks })),
      ...(services[line]!.capacity !== undefined && { capacity: services[line]!.capacity }) };
    counts[cohort] = world.cohorts[cohort]!.count!;
  }
  return { from, underWay: { walks, rides: seated, lines, counts } };
}

/** The part of a cohort that `packets` stand for, with the goals it has left and tomorrow's. */
function partOf(cohort: SimCohort, packets: readonly Packet[], count: number, n: number, now: number, perTick: number, wait: number, whole = false, latency = 0, legacyOpening = false): SimCohort {
  const { at, done } = packets[0]!, places: Record<string, number> = {}, first = packets.find((packet) => packet.next)?.next?.goal;
  const span = (read: (packet: Packet) => number | undefined): Window => {
    const values = packets.map(read).filter((value) => value !== undefined).map((value) => value * perTick - now);
    return [wait + Math.max(0, Math.min(...values)), wait + Math.max(0, ...values)];
  };
  for (const { place } of packets) places[place] = (places[place] ?? 0) + 1;
  const known = typeof at === "string" && cohort.anchors?.[at] !== undefined, going = packets[0]!.next;
  const start = known ? at : "opening";
  const hadWakeGate = !!done[0] && isWakeGate(cohort.goals![0]!, cohort.start as string);
  let firstLeave: number | undefined;
  const goals = cohort.goals!.map((goal, i): { goal: Goal; late: number } => {
    if (done[i]) return { goal: goalFrom(goal, DAY - now, wait), late: 1 };
    if (i !== first) return { goal: goalFrom(goal, -now, wait), late: 0 };
    const pinned = going!.leaves * perTick <= now || packets[0]!.until !== undefined;
    // An unsplit cohort whose departure is still in the future keeps its exact `by` window instead of a finite-packet
    // sample, and restores its opening wake-up stagger below so planner queries do not fire in lockstep on tick 0.
    if (!pinned && whole && goal["by"] !== undefined) {
      firstLeave = span((packet) => packet.next?.leaves)[0];
      return { goal: goalFrom(goal, -now, wait), late: 0 };
    }
    // The next goal is written as the minutes people set off for it: that is what the day so far has settled.
    // A planner cohort cannot query its route planner until `not_before`, so open it `latency` earlier (never before `wait`).
    const rest: Goal = { ...goal }, leaves = span((packet) => packet.next?.leaves), ends = span((packet) => packet.next?.ends);
    const lead = packets[0]!.cohort.planner ? latency : 0;
    const opens: Window = [Math.max(wait, leaves[0] - lead), Math.max(wait, leaves[1] - lead)];
    delete rest["by"];
    return { goal: { ...rest, ...(pinned && { at: packets[0]!.riding ? shares(packets.map((packet) => packet.next!.to)) : { [going!.to]: 1 } }), not_before: writtenWindow(opens), give_up: Math.max(10, minutes(goal["late"] ?? "0m"), Math.round(middle(ends) - middle(opens))) + "m" }, late: 0 };
  });
  const order = goals.sort((a, b) => a.late - b.late).map(({ goal }) => goal);
  // Restore the opening wake-up stagger only when the first departure is far enough ahead that staggering does not
  // delay anyone leaving soon, preventing lockstep tick-0 route-planner queries.
  const wake = !legacyOpening && hadWakeGate && order[0] ? wakeGate(start, order[0], firstLeave, wait) : undefined;
  if (wake) order.unshift(wake);
  // A copy: parts that share their lists would fill the session file with references.
  return structuredClone({ ...cohort, count, ...(n && { seed: partName(cohort.seed ?? "", n) }), start,
    ...(!known && { anchors: { ...cohort.anchors, opening: typeof at === "string" ? { [at]: 1 } : shares(places) } }), goals: order }) as SimCohort;
}

const isWakeGate = (goal: Goal, start: string): boolean =>
  goal["at"] === start && goal["not_before"] !== undefined && goal["by"] === undefined && goal["stay"] === undefined && goal["give_up"] === undefined;

function wakeGate(start: string, first: Goal, firstLeave: number | undefined, wait: number): Goal | undefined {
  if (first["at"] === start || first["not_before"] !== undefined || first["by"] === undefined) return undefined;
  if (firstLeave === undefined || firstLeave - wait < 15) return undefined;
  const end = Math.max(wait + 2, Math.min(wait + 20, Math.floor(firstLeave - 10)));
  return { at: start, not_before: writtenWindow([wait + 1, end]) };
}

// The first two ticks of a crowd's day are its slowest: everybody who is due sets off at once.
const FIRST_TICKS = 2;
/** The ticks a crowd's day opens at, on a whole minute, and is first `shown` at: `earliest`, or as soon after it as it can. */
export function crowdTicks(earliest: number, minutesPerTick: number): { opens: number; shown: number } {
  if (earliest <= 0) return { opens: 0, shown: 0 };
  let whole = 1;
  while (whole < DAY && !Number.isInteger(Math.round(whole * minutesPerTick * 1e6) / 1e6)) whole++;
  const shown = Math.ceil(earliest), opens = Math.max(1, Math.floor((shown - FIRST_TICKS) / whole)) * whole;
  return { opens, shown: Math.max(shown, opens + FIRST_TICKS) };
}

/** Opens the compiled crowd (`crowd`: its cohort ids) at the session's minute, or at the one it comes in at
 *  (`session.crowdFrom`), and names its parts wherever the session names the cohort. */
export function openCrowdDay(world: LiveWorld, session: SessionSettings, crowd: readonly string[], secondsPerTick: number, legacyOpening = false): void {
  const { crowdFrom = 0 } = session, { opens } = crowdTicks(crowdFrom, secondsPerTick / 60);
  const mine = new Set(crowd), own = (id: string): boolean => mine.has(id) || crowd.some((base) => id.startsWith(base + "-"));
  const demand = world.navigation?.["flow_demand"] as { visits: { cohorts: string[] }[] } | undefined;
  const counted = new Set(demand?.visits.flatMap((visit) => visit.cohorts));
  const others = Object.entries(world.cohorts ?? {}).filter(([id]) => !own(id));
  world.cohorts = Object.fromEntries(Object.entries(world.cohorts ?? {}).filter(([id]) => own(id)));
  // A driver's car stands where the driver starts, and the street's own counts send out the people of `flow_demand`.
  const { underWay, from } = openDay(world, session.startMinute, secondsPerTick, (id) => /-drivers(-\d+)?$/.test(id) || counted.has(id), opens * secondsPerTick / 60, legacyOpening);
  const hidden = Object.keys(world.cohorts);
  world.cohorts = Object.fromEntries([...Object.entries(world.cohorts), ...others].sort(([a], [b]) => a < b ? -1 : 1));
  if (underWay || crowdFrom) session.underWay = { walks: {}, rides: [], lines: {}, counts: {}, ...underWay, ...(crowdFrom && { late: { opens, shown: crowdFrom, cohorts: hidden } }) };
  const parts = groupBy(from.keys(), (id) => from.get(id)!), roles = session.populationDay?.roles;
  if (roles) for (const [id, origin] of from) if (roles[origin]) roles[id] = roles[origin];
  if (session.crowdGroups) session.crowdGroups = session.crowdGroups.flatMap((group) => (parts.get(group.cohort) ?? [group.cohort])
    .map((cohort) => ({ ...group, cohort, count: world.cohorts?.[cohort]?.count ?? group.count })));
}

/** A part's name: the views read a cyclist cohort by its ending. */
const partName = (id: string, n: number): string =>
  id.endsWith("-riders") ? id.slice(0, -"-riders".length) + "-part-" + n + "-riders" : id + "-part-" + n;

/** A goal timed from the opening: the part of its times still to come, or tomorrow's. */
function goalFrom(goal: Goal, shift: number, wait: number): Goal {
  const by = windowOf(goal["by"]), opens = windowOf(goal["not_before"]);
  let over = false;
  const moved = (window: Window): unknown => {
    const low = wait + Math.max(0, window[0] + shift), high = wait + Math.max(0, window[1] + shift);
    over ||= low % DAY < wait;
    // Tomorrow's time that falls before the opening's own hour is today's: a day holds each time once.
    return writtenWindow([low % DAY, high >= DAY && low < DAY ? DAY - 1 : high % DAY]);
  };
  const later = { ...goal, ...(opens && { not_before: moved(opens) }), ...(by && { by: moved(by) }) };
  return over ? tomorrow(later) : notBefore(later, wait);
}

/** Goals moved to the opening for people who keep their start: a window the opening cuts keeps the part to come. */
function laterGoals(goals: Goal[], now: number, wait: number): Goal[] {
  const moved = (value: unknown): unknown => {
    const [low, high] = windowOf(value)!;
    if (high <= now && now - low <= 180) return written(wait); // Just missed: they set off at once.
    if (low < now && high > now) return writtenWindow([wait, wait + high - now]);
    const [from, to] = [low, high].map((minute) => (minute - now + wait + DAY) % DAY) as [number, number];
    over ||= from < wait;
    return writtenWindow([from, to]);
  };
  let over = false;
  return goals.map((goal) => {
    over = false;
    const later = { ...goal, ...(goal["by"] !== undefined && { by: moved(goal["by"]) }),
      ...(goal["not_before"] !== undefined && { not_before: moved(goal["not_before"]) }) };
    return over ? tomorrow(later) : notBefore(later, wait);
  });
}
