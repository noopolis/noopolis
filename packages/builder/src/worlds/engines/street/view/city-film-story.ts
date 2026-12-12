// The story a real city's tour film tells: one household of the design, read from the trips its people make every day.
// Someone leaves home for a place where others of the family already are, so they meet there; whoever stays home hears
// about it. With the clock's minute, the story is the one it reaches soonest (the clock jumps only a little to it), else
// the one nearest golden hour. Nothing is made up: who, where and when all come from the design, and the film shows the
// live city doing it. Pure: no clock, no DOM.
import { minuteOf } from "./city-tour-cast.ts";

export interface FilmTrip { departure: string; from: string; to: string; mode: string; minutes?: number | undefined }
export interface FilmPerson { id: string; name: string; role?: string | undefined; child?: boolean | undefined; teamIds: readonly string[]; trips?: readonly FilmTrip[] | undefined }
export interface FilmGroup { id: string; name: string; description?: string | undefined; groupType?: string | undefined; buildingUse?: string | undefined; parentId?: string | null | undefined }
/** Someone in the story; `role` is what they do at the meeting place (a verger, a pupil), when that is where they work or learn. */
export interface FilmCast { id: string; name: string; first: string; role?: string | undefined }

export interface FilmStory {
  /** The household's surname ("Bakker") and its home group. */
  family: string;
  home: { id: string; name: string; district?: string | undefined };
  /** Who leaves home, how and when (minutes of the day), and the planned length of the trip. */
  leaver: FilmCast;
  mode: string;
  depart: number;
  minutes: number;
  /** Where they meet, and who of the family is already there. */
  meet: { id: string; name: string; use?: string | undefined; about?: string | undefined };
  waiting: FilmCast[];
  /** Who of the family is at home when the leaver goes. */
  staying: FilmCast[];
}

const EATING = /cafe|café|restaurant|bar|pub|bakery|canteen|coffee|food/i;
const first = (name: string): string => name.split(/\s+/)[0] || name;
const cast = (p: FilmPerson, at?: string): FilmCast =>
  ({ id: p.id, name: p.name, first: first(p.name), ...(p.role && at && p.teamIds.includes(at) && { role: p.role }) });
const surname = (household: FilmGroup, people: readonly FilmPerson[]): string => {
  const names = people.map(p => p.name.split(/\s+/).slice(1).join(" ")).filter(Boolean);
  const common = names.find(n => names.every(m => m === n));
  return common ? common.charAt(0).toUpperCase() + common.slice(1) : household.name.replace(/\s*household$/i, "");
};

/** Where a person is at a minute of the day by their trips: a place id, or null on the way. The day starts where the
 *  first trip after midnight sets out from, so a night shift that ends at 02:30 begins the day at work. */
export function whereAt(person: FilmPerson, minute: number, home: string | undefined): string | null | undefined {
  const trips = [...person.trips ?? []].sort((a, b) => minuteOf(a.departure) - minuteOf(b.departure));
  let at: string | undefined = trips[0]?.from ?? home;
  for (const trip of trips) {
    const leave = minuteOf(trip.departure);
    if (leave > minute) break;
    if (minute < leave + (trip.minutes ?? 15)) return null;
    at = trip.to;
  }
  return at;
}

export interface StoryOptions {
  /** The minute of the day the film wants its story near: golden hour. */
  golden: number;
  /** The clock's minute of the day now: the story comes soonest after it, at any time of day. */
  now?: number | undefined;
  /** Whether a person draws as a person (not a robot or an animal): the whole cast of a story must. */
  person?: ((id: string) => boolean) | undefined;
  /** The earliest and latest departure the film tells (the evening, or the whole day from `now`). */
  from?: number;
  until?: number;
}

// How long before the departure the film opens, and the score a story loses per minute the clock must jump to it: a
// jump runs the whole city ahead (about three seconds an hour), behind a title card.
const OPENS = 10, JUMP_COST = 1 / 20;
const ahead = (now: number, minute: number): number => ((minute - now) % 1440 + 1440) % 1440;

/** The best story of the design, or undefined when no household has one: someone leaves home, alone, for a place where
 *  at least one of the family stays until well after they arrive. More family waiting there, more at home to tell, a
 *  place to eat or drink, a trip on foot or by bicycle and a time near golden hour (or soon after `now`) make a better story. */
export function filmStory(people: readonly FilmPerson[], groups: readonly FilmGroup[], options: StoryOptions): FilmStory | undefined {
  const { golden, now } = options, { from = now === undefined ? 15 * 60 : 0, until = now === undefined ? 22 * 60 + 30 : 1440 } = options, byId = new Map(groups.map(g => [g.id, g]));
  let best: { story: FilmStory; score: number } | undefined;
  for (const household of groups.filter(g => g.groupType === "Household")) {
    const family = people.filter(p => p.teamIds.includes(household.id));
    if (family.length < 2) continue;
    for (const leaver of family.filter(p => !p.child)) {
      for (const trip of leaver.trips ?? []) {
        const depart = minuteOf(trip.departure), minutes = trip.minutes ?? 15, meet = byId.get(trip.to);
        if (trip.from !== household.id || depart < from || depart > until || !meet || meet.groupType === "Household") continue;
        const others = family.filter(p => p !== leaver);
        // Family already there when the leaver sets out and still there twenty minutes after they arrive: live walks
        // drift from the plan by minutes, so someone only a little ahead may not be there first.
        const waiting = others.filter(p => [depart, depart + minutes, depart + minutes + 20].every(m => whereAt(p, m, household.id) === meet.id));
        if (!waiting.length) continue;
        // Someone leaving with them is no meeting.
        if (others.some(p => p.trips?.some(t => t.from === household.id && t.to === meet.id && Math.abs(minuteOf(t.departure) - depart) < 10))) continue;
        const district = byId.get(household.parentId ?? "")?.name;
        const staying = others.filter(p => whereAt(p, depart, household.id) === household.id);
        if (options.person && ![leaver, ...waiting, ...staying].every(p => options.person!(p.id))) continue;
        const score = 4 * waiting.length + 2 * Math.min(2, staying.length) + (EATING.test(meet.buildingUse ?? "") || EATING.test(meet.name) ? 3 : 0) +
          (/walk|bicycle|bike|cycle/i.test(trip.mode) ? 2 : 0) - (now === undefined ? Math.abs(depart - golden) / 30 : ahead(now, depart - OPENS) * JUMP_COST);
        if (best && score <= best.score) continue;
        best = { score, story: {
          family: surname(household, family), home: { id: household.id, name: household.name, ...(district && { district }) },
          leaver: cast(leaver, meet.id), mode: trip.mode, depart, minutes,
          meet: { id: meet.id, name: meet.name, ...(meet.buildingUse && { use: meet.buildingUse }), ...(meet.description && { about: meet.description }) },
          waiting: waiting.map(p => cast(p, meet.id)), staying: staying.map(p => cast(p)),
        } };
      }
    }
  }
  return best?.story;
}

/** The minute of golden hour: the sun two thirds of the way down its last ten degrees, from a sun elevation by minute. */
export function goldenMinute(elevation: (minute: number) => number): number {
  for (let minute = 12 * 60; minute < 24 * 60; minute += 5) if (elevation(minute) < 4) return minute;
  return 19 * 60;
}
