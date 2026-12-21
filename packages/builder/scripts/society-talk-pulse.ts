// What keeps a room's talk alive: what just happened there, and rest once the talk loops. A small model that keeps
// circling one line is no use asked again; asking it again only feeds it the loop. So after REST tries in a row come to
// nothing the room goes quiet, and something new wakes it: someone comes in or leaves, an order is made or served, or
// QUIET minutes pass. What happened opens the talk again, without the loop that came before it.

/** Failed tries in a row in a place before its talk rests. */
export const REST = 10;
/** Minutes a resting room stays quiet when nothing else happens. */
export const QUIET = 10;
/** The newest happenings a prompt names. */
const KEPT = 4;

const clock = (minute: number): string => String(Math.floor(minute / 60) % 24).padStart(2, "0") + ":" + String(Math.floor(minute % 60)).padStart(2, "0");

interface Room { who: Map<string, string>; news: string[]; rest?: number | undefined; since: number; restart?: number }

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
      if (!r.news.length && minute - r.rest < QUIET) return true;
      if (!r.news.length) r.news = ["it has been quiet here since " + clock(r.rest) + "; it is " + clock(minute) + " now"];
      r.rest = undefined;
      r.restart = said;
      return false;
    },
    /** Rests the place's talk; what it could not get going on is old news by the time it wakes. */
    rest(place: string, minute: number): void { const r = room(place, minute); r.rest = minute; r.news = []; },
    /** What happened in the place since its last line, oldest first. */
    news: (place: string): readonly string[] => rooms.get(place)?.news ?? [],
    /** A line was said: what happened is answered. */
    answered(place: string): void { const r = rooms.get(place); if (r) r.news = []; },
    /** How many lines of the place's talk a speaker hears: those since it last woke from rest, else `all`. */
    heard(place: string, said: number, all: number): number {
      const restart = rooms.get(place)?.restart;
      return restart === undefined ? all : Math.min(all, said - restart);
    },
  };
}
