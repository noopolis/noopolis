// Delivers scheduled transmissions inside one live session, from what the world samples show (LEDGER.md). Each
// session starts from the event ids earlier days' worlds wrote (`before`), so a reset replays the same events and an
// item carried over midnight is never issued or delivered twice; each event_id is written once, so seeks never repeat one.
// A schedule changes while the world plays: items not yet due are replaced, items already due stay as they ran, and an
// item added at or before the clock is refused, so the ledger is always the one a run from the start would write.
import type { NetworkPost, SimEvent, SimSample } from "./live-types.ts";
import type { CompiledTransmission, SourceIssue } from "./live-transmission-schedule.ts";

export const isTransmissionEvent = (e: Pick<SimEvent, "kind">): boolean => e.kind.startsWith("transmission.");

/** One transmission as a run has delivered it so far, folded from its events. */
export interface TransmissionRecord {
  id: string;
  channel: CompiledTransmission["channel"];
  sender: string;
  text: string;
  /** Run minute the designer issued it, when recorded. */
  issued?: number;
  /** The issued report it carried (SOURCE-ISSUE.md), when it came from one. */
  sourceIssue?: SourceIssue;
  /** Run minute it is due. */
  minute: number;
  /** Run minute it went out. */
  sent: number;
  audience: string[];
  /** Each audience member reached: the home set (TV) or "phone" (chat). */
  delivered: { person: string; minute: number; place: string }[];
  /** Where each was while it was there to see: presence only, never proof of watching or reading. */
  received: { person: string; minute: number; place: string }[];
  /** Each phone a chat waited on to be seen until it expired unread (CHAT_UNREAD_MINUTES). */
  expired: { person: string; minute: number }[];
  /** Chat only: each phone it was delivered to that has been neither seen at a place nor expired yet. Never "unread":
   *  no reading is recorded. Not yet due is no record at all. */
  waiting: { person: string; minute: number }[];
  /** Each accepted message that passed it on, by the network message id it came from. */
  shared: { person: string; minute: number; messageId: string }[];
  /** The crowd's homes City TV reached: no one there is tracked, so none of them is a receipt. */
  crowd: { place: string; minute: number }[];
}

type Clock = { minutesPerTick: number };
type Said = { id?: unknown; status?: unknown; network?: unknown; room?: unknown; from?: unknown; actor?: unknown; agent?: unknown; sender?: unknown;
  content?: unknown; text?: unknown; body?: unknown; at_tick?: unknown; source?: unknown };
const said = (m: Said, keys: (keyof Said)[]) => keys.map((k) => m[k]).find((v): v is string => typeof v === "string");

// A full step either side of every window and on each chat's expiry, whichever tick the sample reports.
const windowTicks = (list: readonly CompiledTransmission[]) => [...new Set(list.flatMap((t) => [
  ...Array.from({ length: Math.max(0, t.until - Math.max(0, t.tick - 1)) + 1 }, (_, i) => Math.max(0, t.tick - 1) + i),
  ...(t.expires !== undefined && t.expires >= 0 ? [t.expires] : [])]))].sort((a, b) => a - b);

// The run minute of a tick, rounded to the microminute so a 5 s tick reads 17:38 and 5 s, not a float's tail.
const minuteOf = (t: CompiledTransmission, tick: number, perTick: number): number => Math.round((t.tickMinute + (tick - t.tick) * perTick) * 1e6) / 1e6;

export function openTransmissions(initial: readonly CompiledTransmission[], clock: Clock, crowdHomes: readonly string[] = [],
  before: readonly string[] = []) {
  const written = new Set<string>(before), log: SimEvent[] = [], waiting = new Set<string>(), posts = new Map<string, NetworkPost>(), seenAt = new Map<string, number>();
  let list = initial, stops = windowTicks(list), watch = new Set(stops), active = list.length > 0;
  // A chat an earlier day delivered and nobody has seen or expired waits on in this one.
  for (const t of list) for (const { person } of t.channel === "chat" ? t.audience : []) {
    const id = (kind: string) => "transmission:" + t.id + ":" + kind + ":" + person;
    if (written.has(id("delivered")) && !written.has(id("received")) && !written.has(id("expired"))) waiting.add(id("received"));
  }

  // When a receipt was written: an earlier day's (in `before`) came before anything this world plays.
  const receiptTick = (id: string): number => seenAt.get(id) ?? (written.has(id) ? -Infinity : Infinity);
  function observe(sample: SimSample, events: readonly SimEvent[], messages: readonly unknown[] = []): SimEvent[] {
    const out: SimEvent[] = [];
    if (!list.length) return out;
    const write = (kind: string, id: string, actor: string, tick: number, t: CompiledTransmission, causes: string[], extra: Record<string, unknown> = {}) => {
      if (written.has(id)) return false;
      written.add(id);
      if (kind === "received") seenAt.set(id, tick);
      out.push({ kind: "transmission." + kind, actor, event_id: id, cause_event_ids: causes,
        payload: { tick, content: t.text, value: { id: t.id, channel: t.channel, scheduledMinute: t.minute, minute: minuteOf(t, tick, clock.minutesPerTick), ...extra } } });
      return true;
    };
    const place = new Map<string, string>();
    for (const [where, ids] of Object.entries(sample.occupancy ?? {})) for (const id of ids) place.set(id, where);
    const arrived = new Map<string, { tick: number; place: string }>();
    for (const e of events) if (e.kind === "presence.arrived" && e.actor && e.payload.place)
      arrived.set(e.actor, { tick: e.payload.tick ?? sample.tick, place: e.payload.place });
    for (const t of list) {
      if (sample.tick < t.tick) continue;
      const origin = "transmission:" + t.id + ":origin";
      write("origin", origin, t.sender, sample.tick, t, [], { sender: t.sender, audience: t.audience.map((a) => a.person),
        ...(t.issued !== undefined && { issuedMinute: t.issued }), ...(t.sourceIssue && { sourceIssue: t.sourceIssue }) });
      // City TV also reaches the homes the crowd lives in. Nothing records a member there, so no receipt follows.
      if (t.channel === "tv" && sample.tick < t.until) {
        const homes = new Set(t.audience.map((a) => a.home));
        // The crowd is not tracked one by one, so the event names the home, never a person (kind transmission.crowd).
        for (const home of crowdHomes) if (!homes.has(home)) write("crowd", "transmission:" + t.id + ":crowd:" + home, home, sample.tick, t, [origin], { place: home });
      }
      for (const { person, home } of t.audience) {
        const got = "transmission:" + t.id + ":received:" + person, set = "transmission:" + t.id + ":delivered:" + person;
        // TV reaches the set in each audience home while it airs; chat reaches each member's phone when it is sent.
        if (t.channel === "tv") {
          if (sample.tick >= t.until) continue;
          write("delivered", set, person, sample.tick, t, [origin], { place: home });
          if (place.get(person) === home) write("received", got, person, sample.tick, t, [set], { place: home, basis: "presence" });
          continue;
        }
        if (write("delivered", set, person, sample.tick, t, [origin], { place: "phone" })) waiting.add(got);
        if (!waiting.has(got)) continue;
        const at = arrived.get(person), here = place.get(person), expires = t.expires ?? Infinity;
        const seen = at && at.tick >= t.tick ? at : here ? { tick: sample.tick, place: here } : undefined;
        // Seen at a place before it expires, else unread at its expiry: either ends the wait, once.
        if (seen && seen.tick < expires) write("received", got, person, seen.tick, t, [set], { place: seen.place, basis: "presence" });
        else if (sample.tick >= expires) write("expired", "transmission:" + t.id + ":expired:" + person, person, expires, t, [set]);
        else continue;
        waiting.delete(got);
      }
    }
    // A post that quotes a bulletin, with the network's outcome: "delivered" spreads it, "denied" reached no one and is
    // kept only so the attempt is visible. It credits one bulletin its poster was seen with at or before it was posted:
    // the one its `source` names, else the only one it can be. Two or more candidates and no source: no share at all.
    for (const m of messages as Said[]) {
      const who = said(m, ["from", "actor", "agent", "sender"]), text = said(m, ["content", "text", "body"]), message = said(m, ["id"])?.trim();
      if ((m.status !== "delivered" && m.status !== "denied") || !who || !message || !text || posts.has(message)) continue;
      const quoted = list.filter((t) => sample.tick >= t.tick && text.includes(t.text));
      if (!quoted.length) continue;
      const at = typeof m.at_tick === "number" ? m.at_tick : sample.tick, source = said(m, ["source"]);
      const seen = quoted.filter((t) => receiptTick("transmission:" + t.id + ":received:" + who) <= at);
      const credited = source ? seen.filter((t) => t.id === source) : seen.length === 1 ? seen : [];
      // The post as the network returned it, whoever sent it: the lookup a share's messageId must match.
      posts.set(message, { id: message, status: m.status, from: who, tick: at, text, ...(source && { source }),
        ...(typeof m.network === "string" && { network: m.network }), ...(typeof m.room === "string" && { room: m.room }),
        ...(credited[0] ? { origin: credited[0].id } : seen.length > 1 && { candidates: seen.map((t) => t.id) }) });
      for (const t of credited) {
        const got = "transmission:" + t.id + ":received:" + who;
        write("shared", "transmission:" + t.id + ":shared:" + who + ":" + message, who, at, t, [got], {
          messageId: message, status: m.status, postTick: at, ...(typeof m.network === "string" && { network: m.network }), ...(typeof m.room === "string" && { room: m.room }),
          chain: ["transmission:" + t.id + ":origin", "transmission:" + t.id + ":delivered:" + who, got] });
      }
    }
    log.push(...out);
    return out;
  }
  return {
    get stops() { return stops; },
    /** Whether this session ever had a schedule; one without never carries a ledger. */
    active: () => active,
    /** Replaces the items not yet due at `tick` with `next`'s; returns the ids refused for being due already. */
    schedule(next: readonly CompiledTransmission[], tick: number): string[] {
      const started = list.filter((t) => t.tick <= tick), kept = new Set(started.map((t) => t.id));
      const refused = next.filter((t) => t.tick <= tick && !kept.has(t.id)).map((t) => t.id);
      list = [...started, ...next.filter((t) => t.tick > tick)].sort((a, b) => a.minute - b.minute || a.id.localeCompare(b.id));
      stops = windowTicks(list); watch = new Set(stops); active ||= list.length > 0;
      return refused;
    },
    /** Whether the step at `tick` must be full: inside a window, or while a phone message waits to be read. */
    due: (tick: number) => watch.has(tick) || waiting.size > 0,
    observe,
    /** Every transmission event so far, in order. */
    events: (): SimEvent[] => log.slice(),
    /** Every network post so far that quotes a scheduled text, by message id, as the network returned it. */
    messages: (): NetworkPost[] => [...posts.values()],
  };
}
export type TransmissionSession = ReturnType<typeof openTransmissions>;

/** Transmission events (a frame's, a recording's, repeats allowed) folded into one record per transmission. */
export function transmissionLedger(events: readonly SimEvent[]): TransmissionRecord[] {
  const records = new Map<string, TransmissionRecord>(), seen = new Set<string>();
  for (const e of events) {
    if (!isTransmissionEvent(e) || !e.event_id || seen.has(e.event_id)) continue;
    seen.add(e.event_id);
    const v = e.payload.value as { id: string; channel: TransmissionRecord["channel"]; scheduledMinute: number; minute: number; sender?: string;
      audience?: string[]; place?: string; issuedMinute?: number; messageId?: string; status?: string;
      sourceIssue?: SourceIssue };
    const r = records.get(v.id) ?? { id: v.id, channel: v.channel, sender: v.sender ?? "", text: e.payload.content ?? "", minute: v.scheduledMinute,
      sent: v.minute, audience: [], delivered: [], received: [], shared: [], crowd: [], expired: [], waiting: [] };
    records.set(v.id, r);
    const person = e.actor ?? "";
    if (e.kind === "transmission.origin") Object.assign(r, { sent: v.minute, sender: v.sender ?? r.sender, audience: v.audience ?? [],
      ...(v.issuedMinute !== undefined && { issued: v.issuedMinute }), ...(v.sourceIssue && { sourceIssue: v.sourceIssue }) });
    else if (e.kind === "transmission.delivered") r.delivered.push({ person, minute: v.minute, place: v.place ?? "" });
    else if (e.kind === "transmission.received") r.received.push({ person, minute: v.minute, place: v.place ?? "" });
    else if (e.kind === "transmission.expired") r.expired.push({ person, minute: v.minute });
    else if (e.kind === "transmission.crowd") r.crowd.push({ place: v.place ?? "", minute: v.minute });
    else if (e.kind === "transmission.shared" && v.status === "delivered") r.shared.push({ person, minute: v.minute, messageId: v.messageId ?? "" });
  }
  for (const r of records.values()) if (r.channel === "chat") {
    const ended = new Set([...r.received, ...r.expired].map((x) => x.person));
    r.waiting = r.delivered.filter((d) => !ended.has(d.person)).map(({ person, minute }) => ({ person, minute }));
  }
  return [...records.values()];
}

/** Whether a share event names a real accepted post: its messageId is a network post the run recorded, accepted, from
 *  the share's own actor. A share no post backs (an invented or relabelled id) is not a repost. */
export const backedShare = (share: SimEvent, posts: readonly NetworkPost[]): boolean => {
  const v = share.payload.value as { messageId?: unknown; status?: unknown } | undefined, post = posts.find((p) => p.id === v?.messageId);
  return share.kind === "transmission.shared" && !!share.event_id && !!post && post.status === "delivered" && v?.status === "delivered" && post.from === share.actor;
};
