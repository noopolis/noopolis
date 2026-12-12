// The 2020 applause for health workers as a calendar any scene can read: where it happened (IANA time zones), the
// first and last day, which weekdays, the local clock time, how long it lasted and how (claps, cheers, pots, songs,
// horns), each custom with its sources (public-applause.json). A scene takes part when its date (`liveSession.date`)
// and its city's time zone fall on one. Pure data and dates; the view decides how it looks.
import { z } from "zod";
import data from "./public-applause.json" with { type: "json" };
import { weekdaySchema, populationWeekdays, type PopulationWeekday } from "../population/schema.ts";
import { clockMinute } from "./run-clock.ts";

const isoDate = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/u, "Use a date such as 2020-03-25.");
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, "Use a 24-hour time such as 21:00.");

/** How people took part: clapping, cheering and whistling, banging pots, singing or playing music, honking. */
export const APPLAUSE_STYLES = ["clap", "cheer", "pots", "singing", "horns"] as const;
export type ApplauseStyle = (typeof APPLAUSE_STYLES)[number];

export const applauseCustomSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  region: z.string().min(1),
  timeZones: z.array(z.string().min(1)).min(1),
  // Where only some cities kept it: the Noopolis city ids it holds in (a city id that starts with one counts).
  cities: z.array(z.string().min(1)).optional(),
  from: isoDate,
  to: isoDate,
  weekdays: z.array(weekdaySchema).min(1),
  at: clock,
  minutes: z.number().positive().max(30),
  styles: z.array(z.enum(APPLAUSE_STYLES)).min(1),
  notes: z.string().optional(),
  sources: z.array(z.strictObject({ title: z.string().min(1), url: z.url() })).min(1),
});
export type ApplauseCustom = z.infer<typeof applauseCustomSchema>;

const calendarSchema = z.strictObject({ format: z.literal("noopolis.public-applause.v1"), customs: z.array(applauseCustomSchema) });

let customs: readonly ApplauseCustom[] | undefined;
/** Every custom in the calendar, checked once. */
export const applauseCustoms = (): readonly ApplauseCustom[] => customs ??= calendarSchema.parse(data).customs;

const parts = (date: string): [number, number, number] => [Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10))];

/** The weekday of a calendar date. */
export function weekdayOfDate(date: string): PopulationWeekday {
  const [y, m, d] = parts(date);
  return populationWeekdays[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7] ?? "mon";
}

/** The calendar date `days` after `date` (before, when negative). */
export function addDays(date: string, days: number): string {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d + Math.floor(days))).toISOString().slice(0, 10);
}

/** Where a scene stands: its city's IANA time zone and its Noopolis city id. */
export interface ApplausePlace { timeZone?: string | undefined; city?: string | undefined }

/** One applause where a scene stands: its custom, and when it starts and ends in minutes after local midnight. */
export interface ApplauseOccasion { custom: ApplauseCustom; start: number; end: number }

const holds = (custom: ApplauseCustom, { timeZone, city }: ApplausePlace): boolean =>
  !!timeZone && custom.timeZones.includes(timeZone) && (!custom.cities || (!!city && custom.cities.some((id) => city.startsWith(id))));

/** Every applause held on `date` where a scene stands, earliest first. */
export function applausesOn(place: ApplausePlace, date: string | undefined): ApplauseOccasion[] {
  if (!date || !isoDate.safeParse(date).success) return [];
  const weekday = weekdayOfDate(date);
  return applauseCustoms().filter((c) => holds(c, place) && date >= c.from && date <= c.to && c.weekdays.includes(weekday))
    .map((custom) => ({ custom, start: clockMinute(custom.at), end: clockMinute(custom.at) + custom.minutes }))
    .sort((a, b) => a.start - b.start);
}

/** The applause held on `date` where a scene stands nearest local `minute` (after midnight), within `margin` minutes of
 * its start or end: the one under way, about to start or just over. */
export function applauseNear(place: ApplausePlace, date: string | undefined, minute: number, margin = 0): ApplauseOccasion | undefined {
  return applausesOn(place, date).find((o) => minute >= o.start - margin && minute < o.end + margin);
}

/** A scene's date at a run's `day` (day 0 is `liveSession.date`). */
export const sceneDate = (start: string | undefined, day = 0): string | undefined =>
  start && isoDate.safeParse(start).success ? addDays(start, day) : undefined;
