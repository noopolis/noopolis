// Delivers scheduled transmissions inside one live session, from what the world samples show (LEDGER.md). Each
// session starts empty, so a reset replays the same events; each event_id is written once, so seeks never repeat one.
import type { SimEvent, SimSample } from "./live-types.ts";
import type { CompiledTransmission } from "./live-transmission-schedule.ts";

export const isTransmissionEvent = (e: Pick<SimEvent, "kind">): boolean => e.kind.startsWith("transmission.");

/** One transmission as a run has delivered it so far, folded from its events. */
export interface TransmissionRecord {
  id: string;
  channel: CompiledTransmission["channel"];
  sender: string;
  text: string;
  /** Run minute the designer issued it, when recorded. */
  issued?: number;
  /** Run minute it is due. */
  minute: number;
  /** Run minute it went out. */
  sent: number;
  audience: string[];
  delivered: { person: string; minute: number }[];
  received: { person: string; minute: number; place: string }[];
  shared: { person: string; minute: number }[];
}

type Clock = { startMinute: number; minutesPerTick: number };
type Said = { from?: unknown; actor?: unknown; agent?: unknown; sender?: unknown; content?: unknown; text?: unknown; body?: unknown };
const said = (m: Said, keys: (keyof Said)[]) => keys.map((k) => m[k]).find((v): v is string => typeof v === "string");

export function openTransmissions(list: readonly CompiledTransmission[], clock: Clock) {
  const written = new Set<string>(), log: SimEvent[] = [], waiting = new Set<string>();
  const minuteOf = (tick: number) => clock.startMinute + tick * clock.minutesPerTick;
  // A full step either side of every window, whichever tick the sample reports.
  const stops = [...new Set(list.flatMap((t) => Array.from({ length: t.until - t.tick + 2 }, (_, i) => Math.max(0, t.tick - 1 + i))))].sort((a, b) => a - b);
  const watch = new Set(stops);

  function observe(sample: SimSample, events: readonly SimEvent[], messages: readonly unknown[] = []): SimEvent[] {
    const out: SimEvent[] = [];
    const write = (kind: string, id: string, actor: string, tick: number, t: CompiledTransmission, causes: string[], extra: Record<string, unknown> = {}) => {
      if (written.has(id)) return false;
      written.add(id);
      out.push({ kind: "transmission." + kind, actor, event_id: id, cause_event_ids: causes,
        payload: { tick, content: t.text, value: { id: t.id, channel: t.channel, scheduledMinute: t.minute, minute: minuteOf(tick), ...extra } } });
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
        ...(t.issued !== undefined && { issuedMinute: t.issued }) });
      for (const { person, home } of t.audience) {
        const got = "transmission:" + t.id + ":received:" + person, set = "transmission:" + t.id + ":delivered:" + person;
        // TV reaches the set in each audience home while it airs; chat reaches each member's phone when it is sent.
        if (t.channel === "tv") {
          if (sample.tick >= t.until) continue;
          write("delivered", set, person, sample.tick, t, [origin], { place: home });
          if (place.get(person) === home) write("received", got, person, sample.tick, t, [set], { place: home });
          continue;
        }
        if (write("delivered", set, person, sample.tick, t, [origin], { place: "phone" })) waiting.add(got);
        const at = arrived.get(person), here = place.get(person);
        const seen = at && at.tick >= t.tick ? at : here ? { tick: sample.tick, place: here } : undefined;
        if (seen && write("received", got, person, seen.tick, t, [set], { place: seen.place })) waiting.delete(got);
      }
      // Onward spread only from a recorded message that quotes the text, by someone who had received it.
      for (const m of messages as Said[]) {
        const who = said(m, ["from", "actor", "agent", "sender"]), text = said(m, ["content", "text", "body"]);
        const got = "transmission:" + t.id + ":received:" + who;
        if (who && text?.includes(t.text) && written.has(got))
          write("shared", "transmission:" + t.id + ":shared:" + who + ":" + sample.tick, who, sample.tick, t, [got]);
      }
    }
    log.push(...out);
    return out;
  }
  return {
    stops,
    /** Whether the step at `tick` must be full: inside a window, or while a phone message waits to be read. */
    due: (tick: number) => watch.has(tick) || waiting.size > 0,
    observe,
    /** Every transmission event so far, in order. */
    events: (): SimEvent[] => log.slice(),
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
      audience?: string[]; place?: string; issuedMinute?: number };
    const r = records.get(v.id) ?? { id: v.id, channel: v.channel, sender: v.sender ?? "", text: e.payload.content ?? "", minute: v.scheduledMinute,
      sent: v.minute, audience: [], delivered: [], received: [], shared: [] };
    records.set(v.id, r);
    const person = e.actor ?? "";
    if (e.kind === "transmission.origin") Object.assign(r, { sent: v.minute, sender: v.sender ?? r.sender, audience: v.audience ?? [],
      ...(v.issuedMinute !== undefined && { issued: v.issuedMinute }) });
    else if (e.kind === "transmission.delivered") r.delivered.push({ person, minute: v.minute });
    else if (e.kind === "transmission.received") r.received.push({ person, minute: v.minute, place: v.place ?? "" });
    else if (e.kind === "transmission.shared") r.shared.push({ person, minute: v.minute });
  }
  return [...records.values()];
}
