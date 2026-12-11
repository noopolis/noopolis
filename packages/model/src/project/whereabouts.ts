// Where each person lives and works, and the ordinary day that follows from it. A person's home and workplace are
// places in the design: groups drawn as buildings (a household's home, an office, a cafe, a school). `person.home`
// and `person.work` name them; unset, the person's own household and first workplace stand in. `work: null` means
// no job or school. A person with no daily trips of their own gets a day derived from the two: the commute, work
// hours, lunch, an evening out now and then and the night at home. A stationary person (a counter machine, a kiosk, a
// desk) is fixed at its post: it has no day to walk, and its own trips are never played.
import { isHousehold } from "../skins/renderers.ts";
import { ageGroup, isMinor } from "./age.ts";
import { openThrough, placeWindows, type OpenWindow } from "./opening-hours.ts";
import { resolvePlaceAffordances } from "./place-purposes.ts";
import type { Person, Society, Team, Trip } from "./schema.ts";

const SCHOOL = /school|college|universit|academy|kindergarten|nursery/i;
const SHIFT = /cafe|café|coffee|bakery|bar\b|restaurant|kitchen|shop|store|market|grocery|pharmacy|deli/i;
const EAT = /cafe|café|coffee|bakery|restaurant|kitchen|canteen|deli|market|bar\b|pub\b|bistro|food/i;

const nameOf = (team: Team): string => [team.name, team.buildingUse, team.mapSymbol].filter(Boolean).join(" ");
/** Whether a place serves food to its visitors: by what it offers, else by its name ("canteen", "deli"). */
const servesFood = (s: Society, team: Team): boolean =>
  resolvePlaceAffordances(s, team.id).some((affordance) => affordance.kind !== "work" && affordance.satisfies.includes("eating")) || EAT.test(nameOf(team));
export const isSchool = (team: Team): boolean => team.mapSymbol === "school" || SCHOOL.test(team.buildingUse ?? "") || SCHOOL.test(team.name);

/** Whether a group stands as a place a person can live or work in: not a circle of friends, a district or a mind. */
export const isPlace = (team: Team): boolean =>
  team.groupType !== "Circle" && team.groupType !== "Mind" && team.mapSymbol !== "district";

/** The places a person can live in: every household's home. */
export const homePlaces = (s: Society): Team[] => s.teams.filter((team) => isPlace(team) && isHousehold(team));

/** The places a person can work or study in: every place that is not a home. */
export const workPlaces = (s: Society): Team[] => s.teams.filter((team) => isPlace(team) && !isHousehold(team));

const placeById = (s: Society, id: string | null | undefined): Team | undefined =>
  id ? s.teams.find((team) => team.id === id && isPlace(team)) : undefined;

/** Where a person lives: its chosen home, else its own household. */
export function livesAt(s: Society, person: Person): Team | undefined {
  return placeById(s, person.home) ?? person.teamIds.map((id) => placeById(s, id)).find((team) => !!team && isHousehold(team));
}

/** Where a person works or studies: its chosen place, else its first workplace (a school for a child); none when
 * `work` is null. */
export function worksAt(s: Society, person: Person): Team | undefined {
  if (person.work === null) return undefined;
  const chosen = placeById(s, person.work);
  if (chosen) return chosen;
  const joined = person.teamIds.map((id) => placeById(s, id)).filter((team): team is Team => !!team && !isHousehold(team));
  return isMinor(person) ? joined.find(isSchool) : joined[0];
}

/** Whether a person's body is fixed at its post and never walks. */
export const isStationary = (person: Pick<Person, "stationary">): boolean => person.stationary === true;

/** Where a stationary person stands all day: its workplace, else its first place that is not a home. */
export function postOf(s: Society, person: Person): Team | undefined {
  return worksAt(s, person) ?? person.teamIds.map((id) => placeById(s, id)).find((team) => !!team && !isHousehold(team));
}

/** A stable 32-bit hash, so the same person always draws the same minutes. */
const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
const clock = (minute: number): string => {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const near = (s: Society, from: Team, choices: Team[], key: string): Team | undefined => {
  const district = from.cityDistrict ?? from.parentId;
  const close = choices.filter((team) => (team.cityDistrict ?? team.parentId) === district);
  const pool = close.length ? close : choices;
  return pool[hash(key) % Math.max(1, pool.length)];
};

/** The hours a workplace keeps: a school day, an early shift at a cafe or shop, or office hours. */
export function workHours(team: Team): { start: number; end: number } {
  if (isSchool(team)) return { start: 510, end: 900 };
  if (SHIFT.test(nameOf(team))) return { start: 450, end: 960 };
  return { start: 540, end: 1020 };
}

const minuteOf = (time: string | undefined): number | undefined => {
  const match = /^(\d{1,2}):(\d{2})$/u.exec(time ?? "");
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
};

// A school day by age: a teen starts a little earlier and stays later than a child.
const SCHOOL_DAY = { child: { start: 510, end: 900 }, teen: { start: 495, end: 945 } } as const;

/** The hours a person keeps at its work or school: its own when set and sensible, else its school day by age, else
 * the place's. */
export function hoursOf(person: Person, work: Team): { start: number; end: number } {
  const start = minuteOf(person.hours?.[0]), end = minuteOf(person.hours?.[1]);
  if (start !== undefined && end !== undefined && start < end && end < 1440) return { start, end };
  const group = ageGroup(person);
  return isSchool(work) && group !== "adult" ? { ...SCHOOL_DAY[group] } : workHours(work);
}

const trip = (id: string, from: string, to: string, minute: number): Trip =>
  ({ id, from, to, departure: clock(minute), minutes: 15, mode: "Walk", channels: [] });

/**
 * The ordinary day of a person who lives at one place and works at another: leave home before work starts, lunch out
 * when a place to eat is near, home after work, and now and then an evening out. Minutes vary by person, the same
 * every run. Empty when the person has no home and workplace apart.
 */
export function dailyPlan(s: Society, person: Person, food: Eateries = eateries(s)): Trip[] {
  if (isStationary(person)) return [];
  const home = livesAt(s, person), work = worksAt(s, person);
  if (!home || !work || home.id === work.id) return [];
  const seed = hash(person.id);
  const { start, end } = hoursOf(person, work);
  const trips = [trip("to-work", home.id, work.id, start - 30 + (seed % 16))];
  // A place to eat that is open from arriving (a walk after setting off) to leaving.
  const eatingOpen = (out: number, back: number) =>
    food.filter((place) => place.team.id !== work.id && openThrough(place.windows, out + 15, back)).map((place) => place.team);
  const out = 735 + ((seed >> 4) % 4) * 5;
  const lunch = isMinor(person) || start > 720 || end < 800 ? undefined : near(s, work, eatingOpen(out, out + 40), person.id + "/lunch");
  if (lunch) trips.push(trip("lunch", work.id, lunch.id, out), trip("after-lunch", lunch.id, work.id, out + 40));
  trips.push(trip("home", work.id, home.id, end + ((seed >> 8) % 21)));
  const night = 1170 + ((seed >> 16) % 4) * 5;
  const evening = isMinor(person) || (seed >> 12) % 3 ? undefined : near(s, home, eatingOpen(night, 1290), person.id + "/evening");
  if (evening) trips.push(trip("evening-out", home.id, evening.id, night), trip("evening-home", evening.id, home.id, 1290));
  return trips;
}

/** The places people go out to eat, with the hours they let visitors in; work them out once for many days. */
export type Eateries = readonly { team: Team; windows: OpenWindow[] }[];
export const eateries = (s: Society): Eateries => workPlaces(s).filter((team) => !isSchool(team) && servesFood(s, team))
  .map((team) => ({ team, windows: placeWindows(s, team.id) }));

/** The person's day as the world runs it: none for a stationary body, its own trips when it has a list of them (an
 * empty list stays put), else the day derived from home and work. */
export const tripsOf = (s: Society, person: Person, food?: Eateries): Trip[] =>
  isStationary(person) ? [] : person.trips ?? dailyPlan(s, person, food);

/** The design with every person who has no trips of its own given its derived day, and every stationary one held at
 * its post: no trips, its post listed first so the world starts it there. */
export function withDailyPlans(s: Society): Society {
  let changed = false, food: Eateries | undefined;
  const people = s.people.map((person) => {
    if (isStationary(person)) {
      const post = postOf(s, person);
      changed = true;
      return { ...person, trips: [], teamIds: post ? [post.id, ...person.teamIds.filter((id) => id !== post.id)] : person.teamIds };
    }
    if (person.trips) return person;
    const trips = dailyPlan(s, person, food ??= eateries(s));
    if (!trips.length) return person;
    changed = true;
    return { ...person, trips };
  });
  return changed ? { ...s, people } : s;
}

/**
 * Puts `trip` into the person's own trips (replacing the one with its id), or with `trip` null removes the trip with
 * `removeId`. A person still on its derived day takes that day as its own first, so one edit keeps the rest of it.
 */
export function setTrip(s: Society, person: Person, trip: Trip | null, removeId?: string): void {
  const day = tripsOf(s, person).filter((each) => each.id !== removeId);
  // Removing the last trip of its own brings back the day its home and work give it.
  if (!trip && !day.length) delete person.trips;
  else if (!trip) person.trips = day;
  else person.trips = day.some((each) => each.id === trip.id) ? day.map((each) => (each.id === trip.id ? trip : each)) : [...day, trip];
}
