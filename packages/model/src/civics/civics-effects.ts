// Rules the city keeps. A rule with an effect changes where people may be: quiet hours send the people they apply
// to home, a closing rule shuts a place on its days and hours. The live session rewrites each routine with them
// (`ruledTrips`), the mind run checks them every beat (`civicNow`) and the editor words them (`effectWords`).
// Day 0 of a run is a Monday, as Simfile counts weekdays.
import { populationWeekdays, type PopulationWeekday } from "../population/schema.ts";
import { clockMinute, clockTime, weekdayOf } from "../project/run-clock.ts";
import { tripPlace } from "../project/project-config.ts";
import { tripSites } from "../project/routine-places.ts";
import type { Person, Society, Trip } from "../project/schema.ts";
import { meetingsNow } from "../project/group-meetings.ts";
import { withDailyPlans } from "../project/whereabouts.ts";
import type { CivicRule, LawChange, RuleEffect, RuleText } from "./civics-schema.ts";

const dayNames: Readonly<Record<PopulationWeekday, string>> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday",
};

export { clockMinute, clockTime, weekdayOf } from "../project/run-clock.ts";
export const weekdayName = (day: PopulationWeekday): string => dayNames[day];

/** When a scheduled change happens, in minutes from midnight before the run's first day. */
export const lawMinute = (change: Pick<LawChange, "day" | "time">): number => change.day * 1440 + clockMinute(change.time);

const weekOf = (day: number): string => (day >= 7 ? ", week " + (Math.floor(day / 7) + 1) : "");

/** A day of the run by name: "Tuesday", and after the first week "Tuesday, week 2". */
export const runDayName = (day: number): string => weekdayName(weekdayOf(day)) + weekOf(day);

/** "Tuesday 08:00", and after the first week "Tuesday 08:00, week 2". */
export const lawWhen = (change: Pick<LawChange, "day" | "time">): string =>
  weekdayName(weekdayOf(change.day)) + " " + change.time + weekOf(change.day);

/** The first tick at or after a change's moment, in a session opening at `startMinute` on the first day; changes
 * set before the session opens happen at its first tick. */
export const lawTick = (change: Pick<LawChange, "day" | "time">, startMinute: number, minutesPerTick: number): number =>
  Math.max(0, Math.ceil((lawMinute(change) - startMinute) / minutesPerTick - 1e-9));

/** Whether a clock minute falls between two times; past midnight when `to` comes first, all day when they match. */
export function between(minute: number, from: string, to: string): boolean {
  const start = clockMinute(from), end = clockMinute(to), at = ((minute % 1440) + 1440) % 1440;
  if (start === end) return true;
  return start < end ? at >= start && at < end : at >= start || at < end;
}

/** A moment of a run: the day (0 is a Monday) and the minute of that day. */
export interface CivicMoment { day: number; minute: number }

/** Whether an effect holds at a moment. */
export function effectHolds(effect: RuleEffect, at: CivicMoment): boolean {
  if (effect.kind === "closed" && effect.days.length && !effect.days.includes(weekdayOf(at.day))) return false;
  return between(at.minute, effect.from, effect.to);
}

/** "on Sundays", "on Saturdays and Sundays", or nothing for every day. */
export function daysText(days: readonly PopulationWeekday[]): string {
  if (!days.length || days.length === 7) return "";
  const names = populationWeekdays.filter((day) => days.includes(day)).map((day) => dayNames[day] + "s");
  return "on " + (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0]);
}

/** The words a rule with an effect reads in: its deontic, aim and conditions. */
export function effectWords(effect: RuleEffect, placeName: string): Pick<RuleText, "deontic" | "aim" | "conditions"> {
  const hours = effect.from === effect.to ? "all day" : "from " + effect.from + " to " + effect.to;
  if (effect.kind === "home") return { deontic: "must", aim: "be home", conditions: hours };
  return { deontic: "must", aim: "stay out of " + placeName, conditions: [daysText(effect.days), hours].filter(Boolean).join(", ") };
}

/** Whether a rule applies to a person: no roles named means everyone. */
export const appliesTo = (rule: Pick<RuleText, "attributes">, person: Pick<Person, "civicRole">): boolean =>
  !rule.attributes.length || (person.civicRole !== undefined && rule.attributes.includes(person.civicRole));

/** A person's home: the household they belong to. */
export function homeOf(project: Pick<Society, "teams">, person: Pick<Person, "teamIds">): string | undefined {
  const homes = new Set(project.teams.filter((team) => team.groupType === "Household").map((team) => team.id));
  return person.teamIds.find((id) => homes.has(id));
}

/** What the rules ask right now: who must be home and which places are shut, with the rules doing it. */
export interface CivicNow { home: string[]; closed: string[]; holding: CivicRule[] }

export function civicNow(project: Pick<Society, "teams" | "people">, rules: readonly CivicRule[], at: CivicMoment): CivicNow {
  const holding = rules.filter((rule) => rule.effect && effectHolds(rule.effect, at));
  const home = project.people.filter((person) => holding.some((rule) => rule.effect?.kind === "home" && appliesTo(rule, person)) && homeOf(project, person))
    .map((person) => person.id);
  const closed = [...new Set(holding.flatMap((rule) => (rule.effect?.kind === "closed" ? [rule.effect.place] : [])))];
  return { home, closed, holding };
}

/** Whether a person may be at a place at a moment under the rules. */
export function mayBeAt(rules: readonly CivicRule[], person: Pick<Person, "civicRole">, home: string | undefined, place: string, at: CivicMoment): boolean {
  return !rules.some((rule) => rule.effect && effectHolds(rule.effect, at) && (rule.effect.kind === "closed"
    ? rule.effect.place === place && place !== home
    : appliesTo(rule, person) && home !== undefined && place !== home));
}

// The minutes a rule's effect starts within a day, when the person must check where they are.
const starts = (rules: readonly CivicRule[]): number[] => rules.flatMap((rule) => (rule.effect ? [clockMinute(rule.effect.from)] : []));

/** Rules that held until a moment of the run (minutes from midnight before its first day): the rulebook a live edit
 * replaced. The run keeps them until then and follows the newer rulebook after. */
export interface RuleEpoch { until: number; rules: readonly CivicRule[] }

/**
 * A routine as the rules allow it on one day: a trip that would leave for a place the person may not be at then is
 * dropped, and when a rule starts while the person is somewhere they may not be, they go home. Returns the trips
 * unchanged when no rule touches them. `start` is the minute the run's day begins (the session's opening minute).
 * `before` lists earlier rulebooks by the moment each stopped holding, oldest first: a trip follows the rulebook of its
 * moment, and the person checks where they are when one gives way to the next.
 */
export function ruledTrips(project: Society, person: Person, rules: readonly CivicRule[], day: number, start = 0,
  before: readonly RuleEpoch[] = []): Trip[] {
  const trips = person.trips ?? [], home = homeOf(project, person);
  const dayStart = day * 1440 + start;
  const binding = (rulebook: readonly CivicRule[]): CivicRule[] => rulebook.filter((rule) => rule.effect);
  const bindingAt = (at: number): CivicRule[] => binding(before.find((epoch) => epoch.until > dayStart + at)?.rules ?? rules);
  const every = [rules, ...before.map((epoch) => epoch.rules)].flatMap(binding);
  if (!home || !every.length) return trips;
  const sites = tripSites(project), place = (label: string): string => tripPlace(label, person, sites) ?? label;
  const offset = (minute: number): number => (minute - start + 1440) % 1440;
  const timed = trips.map((trip) => ({ trip, at: offset(clockMinute(trip.departure)), to: place(trip.to) })).sort((a, b) => a.at - b.at);
  const homeward = trips.find((trip) => place(trip.to) === home) ?? trips[0];
  if (!homeward) return trips;
  const turns = before.map((epoch) => epoch.until - dayStart).filter((at) => at > 0 && at < 1440);
  const checks = [0, ...starts(every).map(offset), ...turns];
  const moment = (at: number): CivicMoment => {
    const minute = start + at;
    return { day: day + Math.floor(minute / 1440), minute: minute % 1440 };
  };
  let here = place(timed[0]?.trip.from ?? home), changed = false, sent = 0;
  const out: Trip[] = [];
  const events = [...checks.map((at) => ({ at, check: true as const })), ...timed.map((entry) => ({ ...entry, check: false as const }))]
    .sort((a, b) => a.at - b.at || Number(b.check) - Number(a.check));
  for (const event of events) {
    const now = moment(event.at), held = bindingAt(event.at);
    if (event.check) {
      if (here === home || mayBeAt(held, person, home, here, now)) continue;
      // The way back from here when the routine has one, so a party that went out together comes home together.
      const back = trips.find((trip) => place(trip.from) === here && place(trip.to) === home) ?? homeward;
      out.push({ ...back, id: "rule-home-" + ++sent, from: here, to: home, departure: clockTime(Math.ceil(now.minute)) });
      here = home;
      changed = true;
    } else if (!mayBeAt(held, person, home, event.to, now)) changed = true;
    else {
      if (place(event.trip.from) !== here) changed = true;
      out.push(place(event.trip.from) === here ? event.trip : { ...event.trip, from: here });
      here = event.to;
    }
  }
  return changed ? out.filter((trip) => place(trip.from) !== place(trip.to)) : trips;
}

/** The project with every routine as the rules in force allow it on `day`, after the earlier rulebooks `before`. */
export function withRuledRoutines(project: Society, rules: readonly CivicRule[], day: number, start = 0, before: readonly RuleEpoch[] = []): Society {
  if (![rules, ...before.map((epoch) => epoch.rules)].some((rulebook) => rulebook.some((rule) => rule.effect))) return project;
  return { ...project, people: project.people.map((person) => {
    const trips = ruledTrips(project, person, rules, day, start, before);
    return trips === person.trips ? person : { ...person, trips };
  }) };
}

/** The people whose day a rule changes on the first day it holds (a Monday unless it names days), each day as the
 * world plays it: their own trips, else the day their home and work give them. */
export function touchedBy(project: Society, rule: RuleText): Person[] {
  const effect = rule.effect;
  if (!effect) return [];
  const first = effect.kind === "closed" && effect.days.length ? populationWeekdays.indexOf(effect.days[0] ?? "mon") : 0;
  const ruled: CivicRule = { ...rule, version: 1 }, planned = withDailyPlans(project);
  return planned.people.filter((person) => (person.trips ?? []).length > 0 && ruledTrips(planned, person, [ruled], first) !== person.trips);
}

/** Whether any rule shuts a place on some days only, so a routine differs from one weekday to the next. */
export const byWeekday = (rules: readonly CivicRule[]): boolean =>
  rules.some((rule) => rule.effect?.kind === "closed" && rule.effect.days.length > 0 && rule.effect.days.length < 7);

/** What a mind run is told of the rules each frame: every rule in force as a sentence, who must be home now and
 * which places are shut now, each with the title of the rule doing it, and who has a group meeting now: the place
 * and the words for it. */
export interface CivicView { rules: string[]; home: Record<string, string>; closed: Record<string, string>; meet?: Record<string, { place: string; text: string }> }

export function civicView(project: Pick<Society, "teams" | "people" | "civics" | "outdoorPlaces">, at: CivicMoment, sentence: (rule: CivicRule) => string): CivicView {
  const rules = project.civics?.rulebook.rules ?? [];
  const now = civicNow(project, rules, at);
  const title = (match: (rule: CivicRule) => boolean): string => now.holding.find(match)?.title ?? "";
  const people = new Map(project.people.map((person) => [person.id, person]));
  const placeName = (id: string): string => project.teams.find((team) => team.id === id)?.name ?? project.outdoorPlaces?.find((park) => park.id === id)?.name ?? id;
  const meet = Object.fromEntries(meetingsNow(project, at).flatMap(({ team, meets, members, until }) => members.map((person) =>
    [person.id, { place: meets.place, text: team.name + " meets at " + placeName(meets.place) + " until " + until }] as const)));
  return {
    rules: rules.map((rule) => rule.title + " (v" + rule.version + "): " + sentence(rule)),
    home: Object.fromEntries(now.home.map((id) => [id, title((rule) => rule.effect?.kind === "home" && appliesTo(rule, people.get(id) ?? {}))])),
    closed: Object.fromEntries(now.closed.map((id) => [id, title((rule) => rule.effect?.kind === "closed" && rule.effect.place === id)])),
    ...(Object.keys(meet).length && { meet }),
  };
}

/** A run's moment from its absolute clock minute (the opening minute plus the minutes played). */
export const civicMoment = (absoluteMinute: number): CivicMoment =>
  ({ day: Math.max(0, Math.floor(absoluteMinute / 1440)), minute: ((absoluteMinute % 1440) + 1440) % 1440 });
