// What a designer schedules: a City TV bulletin or a Building chat message at a simulated time (LEDGER.md). Saved
// in `liveSession.transmissions`, an optional list, so old saves stay unchanged. Pure data: no clock, no world.
import { livesAt, type Society } from "@noopolis/model";

export const TRANSMISSION_CHANNELS = ["tv", "chat"] as const;
export type TransmissionChannel = (typeof TRANSMISSION_CHANNELS)[number];

export interface Transmission {
  id: string;
  channel: TransmissionChannel;
  /** Run day, 0 is the first day. */
  day?: number;
  /** Local clock time, "19:00". */
  at: string;
  text: string;
  sender: string;
  /** Chat only: the home whose residents form the chat. */
  building?: string;
  /** TV only: how long the bulletin airs, in minutes (default 5). */
  minutes?: number;
  /** Run minute the designer issued it, read from the run clock when it was scheduled. */
  issued?: number;
  /** The issued report it carries (SOURCE-ISSUE.md): the issue's id for the run, the tick that issued it, its issuer.
   *  One issue on two channels is two transmissions with one sourceIssue. Hand-typed ones have none. */
  sourceIssue?: SourceIssue;
}

export interface SourceIssue { id: string; tick: number; issuer: string }

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u, CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/u;
const whole = (v: unknown, min: number, max: number) => v === undefined || (Number.isInteger(v) && (v as number) >= min && (v as number) <= max);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

const sourceIssue = (v: unknown): v is SourceIssue => {
  const s = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  return typeof v === "object" && v !== null && typeof s.id === "string" && ID.test(s.id) && Number.isInteger(s.tick) && (s.tick as number) >= 0
    && text(s.issuer, 60) && Object.keys(s).every((k) => k === "id" || k === "tick" || k === "issuer");
};

/** Why `row` is not a valid transmission, or undefined when it is. */
export function transmissionProblem(row: unknown): string | undefined {
  const t = (row ?? {}) as Record<string, unknown>;
  if (typeof t.id !== "string" || !ID.test(t.id)) return "Use a lower-case id such as evening-news.";
  if (!TRANSMISSION_CHANNELS.includes(t.channel as TransmissionChannel)) return "Choose City TV or Building chat.";
  if (typeof t.at !== "string" || !CLOCK.test(t.at)) return "Use a 24-hour time such as 19:00.";
  if (!text(t.text, 280)) return "Write the message, up to 280 characters.";
  if (!text(t.sender, 60)) return "Name the sender.";
  if (!whole(t.day, 0, 365) || !whole(t.minutes, 1, 60) || !whole(t.issued, 0, 527040)) return "Use a whole day and 1 to 60 minutes.";
  if (t.channel === "chat" && !text(t.building, 200)) return "Choose the building chat.";
  if (t.sourceIssue !== undefined && !sourceIssue(t.sourceIssue)) return "Name the source issue by id, tick and issuer.";
  const known = new Set(["id", "channel", "day", "at", "text", "sender", "building", "minutes", "issued", "sourceIssue"]);
  return Object.keys(t).every((k) => known.has(k)) ? undefined : "Remove unknown transmission fields.";
}

/** How long a building chat message waits on a phone to be seen before it expires unread (LEDGER.md). */
export const CHAT_UNREAD_MINUTES = 1440;

const clockMinute = (at: string): number => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));

/** One scheduled transmission, placed on the run's ticks with the people it can reach. */
export interface CompiledTransmission {
  id: string;
  channel: TransmissionChannel;
  text: string;
  sender: string;
  /** Run minute it is due: day * 1440 + local minute. */
  minute: number;
  /** Run minute it was issued, when the schedule recorded one. */
  issued?: number;
  /** The issued report it carries, when it came from one. */
  sourceIssue?: SourceIssue;
  /** The first tick at or after the scheduled minute, on the count of the world that plays it. */
  tick: number;
  /** Run minute of that tick, so a later day's world (live-passes.ts) dates it on the session's clock. */
  tickMinute: number;
  /** TV: the airing window ends before this tick. Chat: tick + 1. */
  until: number;
  /** Chat: a message nobody has been seen with expires unread on this tick (CHAT_UNREAD_MINUTES after it is sent). */
  expires?: number;
  /** Who it can reach, with the home each one lives in. */
  audience: { person: string; home: string }[];
}

/** The saved queue, earliest first; anything malformed is left out. */
export function transmissionQueue(society: Pick<Society, "liveSession">): Transmission[] {
  const raw = (society.liveSession as { transmissions?: unknown } | undefined)?.transmissions;
  const rows = Array.isArray(raw) ? raw.filter((row): row is Transmission => !transmissionProblem(row)) : [];
  return rows.sort((a, b) => runMinute(a) - runMinute(b) || a.id.localeCompare(b.id));
}

export const runMinute = (t: Pick<Transmission, "day" | "at">): number => (t.day ?? 0) * 1440 + clockMinute(t.at);

/** The queue with `next` added or replaced by id. */
export function scheduleTransmission(queue: readonly Transmission[], next: Transmission): Transmission[] {
  const problem = transmissionProblem(next);
  if (problem) throw Error(problem);
  return [...queue.filter((t) => t.id !== next.id), next].sort((a, b) => runMinute(a) - runMinute(b) || a.id.localeCompare(b.id));
}

/** The queue without `id`. A transmission already delivered stays in the ledger of the run that delivered it. */
export const cancelTransmission = (queue: readonly Transmission[], id: string): Transmission[] => queue.filter((t) => t.id !== id);

/** Where each resident lives: their chosen home, else their own household (whereabouts.ts). */
export const residentHomes = (society: Society): Map<string, string> =>
  new Map(society.people.flatMap((p) => { const home = livesAt(society, p)?.id; return home ? [[p.id, home] as const] : []; }));

/** The building chats a project can seed: each home with its residents. */
export function buildingChats(society: Society): { building: string; name: string; members: string[] }[] {
  const homes = new Map<string, string[]>();
  for (const [person, home] of residentHomes(society)) homes.set(home, [...homes.get(home) ?? [], person]);
  return [...homes].map(([building, members]) => ({ building, name: society.teams.find((t) => t.id === building)?.name ?? building, members }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The queue placed on the run's clock. Throws when an item falls before the run starts or names no residents. */
export function compileTransmissions(queue: readonly Transmission[], homes: ReadonlyMap<string, string>,
  clock: { startMinute: number; minutesPerTick: number }): CompiledTransmission[] {
  return queue.map((t) => {
    const minute = runMinute(t), offset = minute - clock.startMinute;
    if (offset < 0) throw Error("The " + t.id + " transmission comes before the session starts.");
    const tick = Math.ceil(offset / clock.minutesPerTick - 1e-9);
    const audience = [...homes].flatMap(([person, home]) => t.channel === "tv" || home === t.building ? [{ person, home }] : [])
      .sort((a, b) => a.person.localeCompare(b.person));
    if (!audience.length) throw Error(t.channel === "chat" ? "Choose a building with residents for " + t.id + "." : "Add residents with homes to watch City TV.");
    const ticks = (minutes: number) => Math.max(1, Math.ceil(minutes / clock.minutesPerTick - 1e-9));
    const until = t.channel === "tv" ? tick + ticks(t.minutes ?? 5) : tick + 1;
    return { id: t.id, channel: t.channel, text: t.text, sender: t.sender, minute, ...(t.issued !== undefined && { issued: t.issued }),
      ...(t.sourceIssue && { sourceIssue: { id: t.sourceIssue.id, tick: t.sourceIssue.tick, issuer: t.sourceIssue.issuer } }), tick,
      tickMinute: clock.startMinute + tick * clock.minutesPerTick, until, ...(t.channel === "chat" && { expires: tick + ticks(CHAT_UNREAD_MINUTES) }), audience };
  });
}

/** The saved queue on a session's clock, each resident's home as the world names it (the session's `anchors`, place
 *  to team); nothing when the queue is empty. The compile and the page playing both place it this way. */
export function sessionTransmissions(society: Society, clock: { startMinute: number; minutesPerTick: number },
  anchors: Readonly<Record<string, string>> = {}): CompiledTransmission[] | undefined {
  const queue = transmissionQueue(society);
  if (!queue.length) return undefined;
  const placeOf = new Map(Object.entries(anchors).map(([place, team]) => [team, place]));
  return compileTransmissions(queue, residentHomes(society), clock)
    .map((t) => ({ ...t, audience: t.audience.map((a) => ({ ...a, home: placeOf.get(a.home) ?? a.home })) }));
}

/** The last tick an item can still write on, inclusive: its TV window's last tick or its chat's expiry tick. */
export const transmissionReach = (t: CompiledTransmission): number => Math.max(t.until - 1, t.expires ?? t.until - 1);

/** The items one world of `ticks` ticks starting at session tick `from` plays, on that world's count: those due in
 *  it, and those due earlier that still air or wait to be seen (a negative tick), which it plays on from what the
 *  earlier worlds wrote (`openTransmissions`'s `before`). */
export const passTransmissions = (list: readonly CompiledTransmission[], from: number, ticks: number): CompiledTransmission[] =>
  list.filter((t) => t.tick < from + ticks && transmissionReach(t) >= from)
    .map((t) => ({ ...t, tick: t.tick - from, until: t.until - from, ...(t.expires !== undefined && { expires: t.expires - from }) }));
