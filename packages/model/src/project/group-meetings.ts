// Weekly group meetings in each member's day. A group that meets (`team.meets`: a place, weekdays, a time and a
// length) sends every member there on those days: they leave the day's routine in time to arrive, stay for the
// meeting and then go where the routine would have them by then. The live session compiles one day at a time and
// rewrites each routine with `withMeetings`; the Feed and the minds read who is meeting now with `meetingsNow`.
// Day 0 of a run is a Monday, and a run's day starts at its opening minute, as the civic rules count it.
import { clockMinute as minuteOf, clockTime as clockOf, weekdayOf as weekday } from "./run-clock.ts";
import { populationWeekdays, type PopulationWeekday } from "../population/schema.ts";
import type { GroupMeeting } from "./group-meeting-schema.ts";
import { tripPlace } from "./project-config.ts";
import { tripSites } from "./routine-places.ts";
import type { Person, Society, Team, Trip } from "./schema.ts";
import { isPlace, livesAt, tripsOf } from "./whereabouts.ts";

/** How long ahead of the meeting members set off. */
export const MEETING_WALK = 15;

export interface Meeting { team: Team; meets: GroupMeeting }

/** Every group with a weekly meeting at a place still in the design. */
export function groupMeetings(project: Pick<Society, "teams" | "outdoorPlaces">): Meeting[] {
  const places = new Set([...project.teams.map((team) => team.id), ...(project.outdoorPlaces ?? []).map((place) => place.id)]);
  return project.teams.flatMap((team) => (team.meets && places.has(team.meets.place) ? [{ team, meets: team.meets }] : []));
}

/** Whether some group meets on some days only, so a day's routine differs from one weekday to the next. */
export const meetsWeekly = (project: Pick<Society, "teams" | "outdoorPlaces">): boolean =>
  groupMeetings(project).some(({ meets }) => meets.days.length < 7);

/** The people a group's meeting brings together: its members. */
export const meetingMembers = (project: Pick<Society, "people">, team: Team): Person[] =>
  project.people.filter((person) => person.teamIds.includes(team.id));

/** Whether a meeting falls in the run's day `day`, which starts at the clock minute `start`: a time before the
 * opening minute belongs to the next calendar day. */
export function meetsOnRunDay(meets: GroupMeeting, day: number, start = 0): boolean {
  const next = minuteOf(meets.time) < start ? 1 : 0;
  return meets.days.includes(weekday(day + next));
}

/** A day of trips with one meeting put in: off to its place in time to arrive, and on to where the day has the person
 * once it ends. */
function withMeeting(trips: readonly Trip[], person: Person, project: Society, meeting: Meeting, start: number): Trip[] {
  const sites = tripSites(project), place = (label: string): string => tripPlace(label, person, sites) ?? label;
  const offset = (minute: number): number => (minute - start + 1440) % 1440;
  const arrive = offset(minuteOf(meeting.meets.time)), go = Math.max(0, arrive - MEETING_WALK), back = Math.min(1439, arrive + meeting.meets.minutes);
  const timed = trips.map((trip) => ({ trip, at: offset(minuteOf(trip.departure)) })).sort((a, b) => a.at - b.at);
  const first = timed[0]?.trip.from ?? livesAt(project, person)?.id;
  if (!first) return [...trips];
  const where = (at: number): string => place(timed.filter((entry) => entry.at < at).at(-1)?.trip.to ?? first);
  const target = meeting.meets.place, before = where(go), after = where(back);
  const leg = (id: string, from: string, to: string, minute: number): Trip =>
    ({ id: id + "-" + meeting.team.id, from, to, departure: clockOf(start + minute), minutes: MEETING_WALK, mode: "Walk", channels: [] });
  const out: Trip[] = timed.filter((entry) => entry.at < go).map((entry) => entry.trip);
  if (before !== target) out.push(leg("meeting", before, target, go));
  if (after !== target) out.push(leg("return-from-meeting", target, after, back));
  let here = after;
  for (const { trip, at } of timed) {
    if (at < back) continue;
    out.push(place(trip.from) === here ? trip : { ...trip, from: here });
    here = place(trip.to);
  }
  return out.filter((trip) => place(trip.from) !== place(trip.to));
}

/** A person's trips on the run's day `day` with their groups' meetings put in; their own trips when none meets. */
export function meetingTrips(project: Society, person: Person, day: number, start = 0): Trip[] {
  const trips = tripsOf(project, person);
  return groupMeetings(project).filter(({ team, meets }) => person.teamIds.includes(team.id) && meetsOnRunDay(meets, day, start))
    .reduce((day, meeting) => withMeeting(day, person, project, meeting, start), trips);
}

/** The walks to and from each weekly meeting a person goes to, each tagged with the weekdays it happens on, for a
 * calendar that lays out every day of the week from one list of trips. */
export function meetingLegs(project: Society, person: Person): Trip[] {
  const trips = tripsOf(project, person);
  return groupMeetings(project).filter(({ team }) => person.teamIds.includes(team.id)).flatMap((meeting) =>
    withMeeting(trips, person, project, meeting, 0).filter((trip) => trip.id.endsWith("meeting-" + meeting.team.id)).map((trip) => ({ ...trip, days: [...meeting.meets.days] })));
}

/** The design with every member's day keeping their groups' meetings on the run's day `day`. People the minds steer
 * (`liveSession.agents`) keep their own way there: the wake tells them (`meetingsNow`). */
export function withMeetings(project: Society, day: number, start = 0): Society {
  const meetings = groupMeetings(project).filter(({ meets }) => meetsOnRunDay(meets, day, start));
  if (!meetings.length) return project;
  const steered = new Set(project.liveSession?.agents);
  const members = new Set(meetings.flatMap(({ team }) => meetingMembers(project, team).map((person) => person.id)));
  return { ...project, people: project.people.map((person) =>
    !members.has(person.id) || steered.has(person.id) ? person : { ...person, trips: meetingTrips(project, person, day, start) }) };
}

/** A meeting that holds at a moment of the run (day 0 a Monday, minute of that calendar day). */
export interface MeetingNow { team: Team; meets: GroupMeeting; members: Person[]; until: string }

export function meetingsNow(project: Pick<Society, "teams" | "people" | "outdoorPlaces">, at: { day: number; minute: number }): MeetingNow[] {
  return groupMeetings(project).flatMap(({ team, meets }) => {
    const from = minuteOf(meets.time), to = from + meets.minutes;
    const today = meets.days.includes(weekday(at.day)) && at.minute >= from && at.minute < to;
    const spill = to > 1440 && meets.days.includes(weekday(at.day - 1)) && at.minute < to - 1440;
    return today || spill ? [{ team, meets, members: meetingMembers(project, team), until: clockOf(to) }] : [];
  });
}

/** "every Saturday at 10:00 for 1 h 30 min", "Mondays and Thursdays at 18:00 for 45 min", "every day at 09:00 for 1 h". */
export function meetingWhen(meets: GroupMeeting, dayName: (day: PopulationWeekday) => string): string {
  const days = populationWeekdays.filter((day) => meets.days.includes(day));
  const names = days.map((day) => dayName(day) + "s");
  const on = days.length === 7 ? "every day" : days.length === 1 ? "every " + dayName(days[0] ?? "mon")
    : names.slice(0, -1).join(", ") + " and " + names.at(-1);
  const hours = Math.floor(meets.minutes / 60), minutes = meets.minutes % 60;
  const length = [hours ? hours + " h" : "", minutes ? minutes + " min" : ""].filter(Boolean).join(" ");
  return on + " at " + meets.time + " for " + length;
}

/** The places a group may meet at, by name: every place in the design (not a circle, district or mind) and the parks. */
export function meetingPlaces(project: Pick<Society, "teams" | "outdoorPlaces" | "rootGroupId">, team: Team): [string, string][] {
  const places = project.teams.filter((place) => place.id !== team.id && place.id !== project.rootGroupId && isPlace(place));
  return [...places.map((place) => [place.id, place.name] as [string, string]), ...(project.outdoorPlaces ?? []).map((park) => [park.id, park.name] as [string, string])];
}

const DAY_WORDS: readonly [PopulationWeekday, RegExp][] = [["mon", /\bmon(day)?s?\b/iu], ["tue", /\btues?(day)?s?\b/iu], ["wed", /\bwed(nesday)?s?\b/iu],
  ["thu", /\bthu(rs?)?(day)?s?\b/iu], ["fri", /\bfri(day)?s?\b/iu], ["sat", /\bsat(urday)?s?\b/iu], ["sun", /\bsun(day)?s?\b/iu]];

/** A weekly meeting a group's own words describe ("Meet at Corner Café every Saturday at 10:00"), for the editor to
 * offer: weekdays, a clock time and a place named in the text. Undefined unless all three are there. */
export function meetingInWords(text: string, places: readonly [string, string][]): GroupMeeting | undefined {
  const days = DAY_WORDS.filter(([, words]) => words.test(text)).map(([day]) => day);
  const clock = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/u.exec(text) ?? /\b(1[0-2]|0?[1-9])\s*(am|pm)\b/iu.exec(text);
  const place = [...places].sort((a, b) => b[1].length - a[1].length).find(([, name]) => name && text.toLowerCase().includes(name.toLowerCase()));
  if (!days.length || !clock || !place) return undefined;
  const pm = clock[2]?.toLowerCase() === "pm", am = clock[2]?.toLowerCase() === "am";
  const hours = (Number(clock[1]) % (am || pm ? 12 : 24)) + (pm ? 12 : 0), minutes = am || pm ? 0 : Number(clock[2]);
  return { place: place[0], days, time: String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0"), minutes: 60 };
}
