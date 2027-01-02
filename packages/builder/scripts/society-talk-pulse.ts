// What keeps a room's talk alive: what just happened there, and rest once the talk loops. A small model that keeps
// circling one line is no use asked again; asking it again only feeds it the loop. So after REST tries in a row come to
// nothing the room goes quiet, and something new wakes it: someone comes in or leaves, an order is made or served, or
// QUIET minutes pass. What happened opens the talk again, without the loop that came before it.

/** Failed tries in a row in a place before its talk rests. */
export const REST = 10;
/** Minutes a resting room stays quiet when nothing else happens. */
export const QUIET = 10;
/** Sim-minute pacing tiers in teacher mode (`localModel === false`). */
export const PACE_SOCIAL = 1;
export const PACE_AMBIENT = 5;
export const PACE_QUIET = 15;
/** The newest happenings a prompt names. */
const KEPT = 4;

const SOCIAL_ACTIVITIES = new Set(["eat", "cook", "sofa", "meme", "laugh", "applaud"]);
const AMBIENT_ACTIVITIES = new Set(["tv", "game", "stove", "fridge", "sink", "window"]);
const QUIET_ACTIVITIES = new Set(["read", "work", "tinker", "call", "scroll", "bath"]);
const ROUTINE_SOLO_NOTE = /\bstarted\s+(?:reading|working|fixing|washing|checking|looking|watching|taking a phone)\b/i;

/** Sim-minute target gap between lines in a room given the activities of those present.
 * Rooms with no home activity (shops, clinics) or any social activity pace briskly;
 * quiet solo blocks pace slowly unless interruptive news arrives. */
export function talkPaceMinutes(activities: readonly (string | undefined)[]): number {
  let pace = PACE_QUIET;
  for (const activity of activities) {
    if (!activity || SOCIAL_ACTIVITIES.has(activity)) return PACE_SOCIAL;
    if (AMBIENT_ACTIVITIES.has(activity)) pace = Math.min(pace, PACE_AMBIENT);
    else if (!QUIET_ACTIVITIES.has(activity)) return PACE_SOCIAL;
  }
  return activities.length ? pace : PACE_SOCIAL;
}

/** True when pending room news should interrupt a quiet pacing gap (arrivals, departures, health, service, or social shifts). */
export const hasInterruptiveNews = (news: readonly string[]): boolean =>
  news.some((item) => !/^it has been quiet here/i.test(item) && !ROUTINE_SOLO_NOTE.test(item));

const clock = (minute: number): string => String(Math.floor(minute / 60) % 24).padStart(2, "0") + ":" + String(Math.floor(minute % 60)).padStart(2, "0");
const elapsed = (minute: number, start: number): number => (minute >= start ? minute - start : minute + 1440 - start);

interface Room { who: Map<string, string>; news: string[]; rest?: number | undefined; since: number; restart?: number | undefined }

/** One room's pulse per place: who is there, what happened since the last line, and whether the talk rests. */
export function talkPulse(news?: (place: string, since: number) => string[]) {
  const rooms = new Map<string, Room>();
  const room = (place: string, minute: number): Room => {
    const found = rooms.get(place);
    if (found) return found;
    const fresh: Room = { who: new Map(), news: [], since: minute };
    rooms.set(place, fresh);
    return fresh;
  };
  return {
    /** Notes who is in each place this beat and what happened there; arrivals and departures are happenings too. */
    observe(present: ReadonlyMap<string, readonly { id: string; name: string }[]>, minute: number): void {
      for (const place of new Set([...rooms.keys(), ...present.keys()])) {
        const first = !rooms.has(place), r = room(place, minute), now = new Map((present.get(place) ?? []).map((agent) => [agent.id, agent.name]));
        const happened = [
          ...[...now].filter(([id]) => !first && !r.who.has(id)).map(([, name]) => name + " came in"),
          ...[...r.who].filter(([id]) => !now.has(id)).map(([, name]) => name + " left"),
          ...news?.(place, r.since) ?? [],
        ];
        r.who = now;
        r.since = minute;
        if (happened.length) r.news = [...r.news, ...happened].slice(-KEPT);
      }
    },
    /** Whether the place's talk rests now. A resting room wakes on news, or after QUIET minutes with the time as its news. */
    resting(place: string, minute: number, said: number): boolean {
      const r = room(place, minute);
      if (r.rest === undefined) return false;
      if (!r.news.length && elapsed(minute, r.rest) < QUIET) return true;
      if (!r.news.length) r.news = ["it has been quiet here since " + clock(r.rest) + "; it is " + clock(minute) + " now"];
      r.rest = undefined;
      r.restart = said;
      return false;
    },
    /** Rests the place's talk; what it could not get going on is old news by the time it wakes. */
    rest(place: string, minute: number): void { const r = room(place, minute); r.rest = minute; r.news = []; },
    /** Clears rest restart cursors when a new day starts afresh. */
    newDay(): void { for (const r of rooms.values()) r.restart = undefined; },
    /** What happened in the place since its last line, oldest first. */
    news: (place: string): readonly string[] => rooms.get(place)?.news ?? [],
    /** A line was said: what happened is answered. */
    answered(place: string): void { const r = rooms.get(place); if (r) r.news = []; },
    /** How many lines of the place's talk a speaker hears: those since it last woke from rest plus `carry`, else `all`. */
    heard(place: string, said: number, all: number, carry = 0): number {
      const restart = rooms.get(place)?.restart;
      return restart === undefined ? all : Math.min(all, Math.max(0, said - restart) + carry);
    },
  };
}
