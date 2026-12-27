// A whole day at home for someone with nowhere to go (no trips): the bathroom on waking and now and then through the
// day, breakfast, lunch and dinner cooked and eaten together, a working day at the kitchen table for whoever has a
// laptop, chores, a repair, a call and a phone at the window, a book and a nap on the bed, the window moments the
// household keeps (team.homeDay), and the sofa only in the evening. Each member's day is a list of spans in priority
// order, laid out from the household's meals, so any meal times give a whole day. A pure function of the minute.
import type { HomeMoment, HouseholdMeals, Person } from "@noopolis/model";

/** Where someone at home is and what they do there; each maps to one home spot (house-routines.ts). */
export type StayActivity = "sleep" | "nap" | "bath" | "eat" | "stove" | "fridge" | "sink" | "work" | "tinker" | "read" | "scroll" |
  "call" | "applaud" | "window" | "game" | "tv" | "sofa" | "meme" | "laugh";

interface Span { from: number; to: number; act: StayActivity }
interface Window { start: number; end: number }

const LUNCH: Window = { start: 13 * 60, end: 13 * 60 + 40 };
// The earliest the household goes to bed, and how long after dinner it stays up at least.
const BEDTIME = 22 * 60 + 30, AFTER_DINNER = 75;
// The evening, from when the sofa is fine.
const EVENING = 19 * 60;

// When one shows the other something on the phone, on the sofa after dinner.
const show = (d: Window): number => Math.max(EVENING + 10, d.end + 25);
const at = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const wrap = (minute: number): number => ((minute % 1440) + 1440) % 1440;

const child = (person: Person): boolean => person.age !== undefined && person.age < 14;

/** A laptop enables remote work for an adult whose role allows it. */
export const worksAtHome = (person: Person): boolean =>
  !child(person) && !/\b(?:retired|retiree|cashier)\b/iu.test(person.role) &&
  (person.items ?? []).some((item) => /laptop|computer/iu.test(item.label ?? item.id));

/** When the household goes to bed: after its dinner, never before half past ten. */
export const bedtimeOf = (meals: HouseholdMeals): number => Math.max(BEDTIME, meals.dinner.end + AFTER_DINNER);

// The worker's day: the morning and the afternoon at the table on the laptop, the bathroom between, a call after lunch,
// help with dinner, washing up after it and the sofa with the phone until bed, where they read before sleep.
function workerDay(b: Window, l: Window, d: Window, sleep: number, wake: number): Span[] {
  const workFrom = Math.max(b.end + 12, 8 * 60 + 30), workTo = Math.min(17 * 60 + 30, d.start - 60);
  return [
    { from: wake, to: wake + 12, act: "bath" }, { from: wake + 12, to: b.start - 8, act: "read" }, { from: b.start - 8, to: b.start, act: "fridge" },
    { from: b.end, to: b.end + 12, act: "bath" }, { from: 10 * 60 + 45, to: 10 * 60 + 55, act: "bath" },
    { from: 15 * 60 + 30, to: 15 * 60 + 40, act: "bath" }, { from: workFrom, to: l.start - 10, act: "work" },
    { from: l.start - 10, to: l.start, act: "fridge" }, { from: l.end, to: l.end + 25, act: "call" },
    { from: l.end + 25, to: workTo, act: "work" },
    { from: workTo, to: workTo + 60, act: "read" }, { from: workTo + 60, to: workTo + 75, act: "bath" },
    { from: workTo + 75, to: workTo + 95, act: "call" }, { from: workTo + 95, to: workTo + 120, act: "scroll" },
    { from: Math.max(EVENING + 30, workTo + 120), to: d.start - 55, act: "tv" },
    { from: d.start - 45, to: d.start - 20, act: "sink" }, { from: d.start - 20, to: d.start, act: "fridge" },
    { from: d.end, to: d.end + 15, act: "sink" }, { from: show(d), to: show(d) + 8, act: "meme" },
    { from: sleep - 25, to: sleep - 15, act: "bath" }, { from: sleep - 15, to: sleep, act: "read" },
    { from: Math.max(d.end + 15, EVENING), to: sleep - 25, act: "tv" },
  ];
}

// The keeper's day: breakfast, lunch and dinner at the stove, the washing up, a repair at the table, a call and the phone
// at the window, a nap after lunch, books, evening TV news and games on the sofa, and the bathroom between. Only the first
// keeper cooks; the others keep the same day a few minutes apart, away from the stove.
function keeperDay(b: Window, l: Window, d: Window, sleep: number, wake: number, cook: boolean, k: number): Span[] {
  const later = k * 12, gameTo = d.start - 58, tvFrom = Math.min(gameTo, EVENING + 45);
  return [
    ...(cook ? [{ from: b.start - 18, to: b.start, act: "stove" as const }, { from: b.end, to: b.end + 18, act: "sink" as const },
      { from: l.start - 50, to: l.start - 42, act: "fridge" as const }, { from: l.start - 42, to: l.start, act: "stove" as const },
      { from: l.end, to: l.end + 20, act: "sink" as const }, { from: d.start - 58, to: d.start - 50, act: "fridge" as const },
      { from: d.start - 50, to: d.start, act: "stove" as const }] : []),
    { from: wake + later, to: wake + later + 12, act: "bath" }, { from: b.end + 18, to: b.end + 45, act: "scroll" },
    { from: 11 * 60, to: l.start - 80, act: "read" },
    { from: l.start - 80 + later, to: l.start - 70 + later, act: "bath" }, { from: l.start - 70, to: l.start - 50, act: "call" },
    { from: l.end + 20, to: l.end + 75, act: "nap" }, { from: l.end + 75 + later, to: l.end + 85 + later, act: "bath" },
    { from: 16 * 60 + 30, to: 17 * 60 + 45, act: "read" }, { from: 17 * 60 + 45, to: 18 * 60 + 10, act: "window" },
    { from: 18 * 60 + 10, to: 18 * 60 + 35, act: "scroll" },
    { from: EVENING, to: tvFrom, act: "game" }, { from: tvFrom, to: gameTo, act: "tv" },
    { from: d.end + later, to: d.end + later + 10, act: "bath" },
    { from: show(d), to: show(d) + 8, act: "laugh" }, { from: sleep - 10 - later, to: sleep - later, act: "bath" },
    { from: Math.max(EVENING, d.end + 10), to: show(d), act: "tv" },
    { from: show(d) + 8, to: sleep - 10, act: "game" },
  ];
}

// Children use the book, game and television poses, without taking a turn at the stove or on the phone.
function childDay(wake: number, sleep: number): Span[] {
  return [
    { from: wake, to: wake + 10, act: "bath" },
    { from: 10 * 60 + 30, to: 11 * 60, act: "game" },
    { from: 12 * 60 + 30, to: LUNCH.start, act: "tv" },
    { from: LUNCH.end + 15, to: LUNCH.end + 25, act: "bath" },
    { from: 15 * 60, to: 16 * 60, act: "game" },
    { from: 17 * 60, to: 17 * 60 + 30, act: "window" },
    { from: EVENING, to: EVENING + 45, act: "tv" },
    { from: sleep - 30, to: sleep - 20, act: "bath" },
    { from: sleep - 20, to: sleep, act: "read" },
  ];
}

function windowSpans(moment: HomeMoment): Span[] {
  const from = at(moment.at), to = from + moment.minutes;
  // For the 21:00 balcony applause, gather at the window first and join the neighbourhood on the hour.
  const hour = 21 * 60;
  if (moment.act === "applaud" && from < hour - 1 && to > hour && from >= hour - 10) {
    return [{ from, to: hour - 1, act: "window" }, { from: hour - 1, to: Math.min(to, hour + 5), act: "applaud" }];
  }
  return [{ from, to, act: moment.act }];
}

interface Day { wake: number; sleep: number; spans: Span[]; evening: StayActivity; daytime: StayActivity }
const days = new WeakMap<HouseholdMeals, Map<string, Day>>();

function dayOf(members: readonly Person[], index: number, meals: HouseholdMeals, moments: readonly HomeMoment[]): Day {
  const person = members[index]!;
  const key = `${person.id}|${person.age}|${person.role}|${index}|${members.length}|${moments.map((m) => m.at + m.minutes + m.act).join()}`;
  let byMember = days.get(meals);
  if (!byMember) days.set(meals, byMember = new Map());
  const kept = byMember.get(key);
  if (kept) return kept;
  const kid = child(person);
  const workers = members.length === 1 && (person.age ?? 0) >= 65 ? [] : members.filter(worksAtHome);
  const worker = workers.includes(person);
  const keepers = members.filter((member) => !child(member) && !workers.includes(member));
  const k = Math.max(0, keepers.indexOf(person)), b = meals.breakfast, d = meals.dinner, sleep = bedtimeOf(meals) + Math.min(index, 5);
  // The worker gets up first; the keeper lies in a little longer and makes breakfast.
  const wake = b.start - (worker ? 45 + workers.indexOf(person) * 4 : kid ? 15 : 30 - k * 4);
  const meal = (w: Window): Span => ({ from: w.start, to: w.end, act: "eat" });
  const together = moments.flatMap(windowSpans);
  const own = kid ? childDay(wake, sleep) : worker ? workerDay(b, LUNCH, d, sleep, wake) : keeperDay(b, LUNCH, d, sleep, wake, k === 0, k);
  const day: Day = { wake, sleep, spans: [...together, meal(b), meal(LUNCH), meal(d), ...own].filter((s) => s.to > s.from),
    evening: worker ? "sofa" : "game", daytime: worker || kid ? "read" : "tinker" };
  byMember.set(key, day);
  return day;
}

/** What a member of a household who stays home all day does at `minute`. */
export function stayHomeActivity(members: readonly Person[], index: number, minute: number, meals: HouseholdMeals,
  moments: readonly HomeMoment[] = []): StayActivity {
  const m = wrap(minute), day = dayOf(members, index, meals, moments);
  if (m >= day.sleep || m < day.wake) return "sleep";
  const span = day.spans.find((s) => m >= s.from && m < s.to);
  if (span) return span.act;
  return m >= EVENING ? day.evening : day.daytime;
}
