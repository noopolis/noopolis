// The V33 Interventions pages (Design-Board v33 broadcast, message, schedule, chattime, queued, sentchat) as plain
// data: what the designer drafts, when it falls on the run's clock and what the run's ledger says happened to it.
import type { Society } from "@noopolis/model";
import { buildingChats, CROWD, runMinute, transmissionLedger, transmissionQueue, type SimEvent, type Transmission,
  type TransmissionChannel, type TransmissionRecord } from "../../simulation/live/index.ts";

export const INTERVENTION_PAGES = ["broadcast", "message", "schedule", "chattime", "queued", "sentchat"] as const;
export type InterventionPage = (typeof INTERVENTION_PAGES)[number];
export const isInterventionPage = (page: string): page is InterventionPage => (INTERVENTION_PAGES as readonly string[]).includes(page);

/** Where each page's back chevron goes. */
export const INTERVENTION_PARENT: Record<InterventionPage, "interventions" | InterventionPage> = {
  broadcast: "interventions", message: "interventions", schedule: "broadcast", chattime: "message", queued: "interventions", sentchat: "interventions",
};
export const channelPage = (channel: TransmissionChannel, step: "compose" | "time" | "queue"): InterventionPage =>
  ({ compose: { tv: "broadcast", chat: "message" }, time: { tv: "schedule", chat: "chattime" }, queue: { tv: "queued", chat: "sentchat" } } as const)[step][channel];
export const pageChannel = (page: InterventionPage): TransmissionChannel => (["broadcast", "schedule", "queued"].includes(page) ? "tv" : "chat");

export interface Draft { channel: TransmissionChannel; text: string; sender: string; building: string; at: string; minutes: number }

export const CHANNEL_NAME: Record<TransmissionChannel, string> = { tv: "City TV", chat: "Building chat" };
const SENDER: Record<TransmissionChannel, string> = { tv: "City newsroom", chat: "Residents' association" };

export const clockText = (minute: number): string => {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const clockMinute = (at: string): number => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));

/** A fresh draft: the next whole hour after now on the run's clock, the first building chat. */
export function newDraft(society: Society, channel: TransmissionChannel, now: number | undefined): Draft {
  const next = now === undefined ? 19 * 60 : Math.floor(now / 60 + 1) * 60;
  return { channel, text: "", sender: SENDER[channel], building: buildingChats(society)[0]?.building ?? "", at: clockText(next), minutes: 5 };
}

/** The run day a draft's clock time falls on: today if still ahead, else tomorrow. */
export const draftDay = (at: string, now: number | undefined): number => {
  if (now === undefined) return 0;
  const today = Math.floor(now / 1440);
  return today * 1440 + clockMinute(at) > now ? today : today + 1;
};

export const dayLabel = (society: Society, day: number): string => {
  const date = (society.liveSession as { date?: string } | undefined)?.date;
  if (!date) return "Day " + (day + 1);
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + day);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
};

/** The transmission a draft schedules, with a stable id unique in the queue, or why it cannot be scheduled yet. */
export function draftTransmission(society: Society, draft: Draft, now: number | undefined): Transmission | string {
  if (!draft.text.trim()) return "Write the message first.";
  if (now === undefined) return "Start the session to schedule on its clock.";
  if (draft.channel === "chat" && !draft.building) return "Choose a building chat.";
  const day = draftDay(draft.at, now), queue = transmissionQueue(society);
  const start = (society.liveSession?.startMinute ?? 0);
  if (day * 1440 + clockMinute(draft.at) < start) return "Choose a time after the session starts.";
  const base = draft.channel + "-" + (day ? "d" + day + "-" : "") + draft.at.replace(":", "");
  let id = base;
  for (let n = 2; queue.some((t) => t.id === id); n++) id = base + "-" + n;
  return { id, channel: draft.channel, ...(day ? { day } : {}), at: draft.at, text: draft.text.trim(), sender: draft.sender.trim() || SENDER[draft.channel],
    ...(draft.channel === "chat" ? { building: draft.building } : { minutes: draft.minutes }), issued: Math.floor(now) };
}

export interface QueueRow { item: Transmission; due: number; record: TransmissionRecord | undefined; state: "waiting" | "sent" }

/** The saved queue of one channel beside what the run's ledger says happened to each item. */
export function queueRows(society: Society, channel: TransmissionChannel, events: readonly SimEvent[]): QueueRow[] {
  const ledger = new Map(transmissionLedger(events).map((r) => [r.id, r]));
  return transmissionQueue(society).filter((t) => t.channel === channel).map((item) => {
    const record = ledger.get(item.id);
    return { item, due: runMinute(item), record, state: record ? "sent" : "waiting" };
  });
}

const count = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);
/** One line of what happened: the homes or phones it reached and who was there. Presence only: the run records no
 *  watching or reading, so the line never claims either. */
export function rowSummary(row: QueueRow): string {
  const r = row.record;
  if (!r) return "Waiting · due " + clockText(row.due);
  const residents = r.delivered.filter((x) => x.person !== CROWD), crowd = r.delivered.length - residents.length;
  const there = new Set(r.received.map((x) => x.person)).size, people = new Set(residents.map((x) => x.person)).size;
  const reach = r.channel === "tv" ? count(new Set(residents.map((x) => x.place)).size, "home") + " · " + count(people, "resident") : count(people, "phone");
  return "Sent " + clockText(r.sent) + " · " + reach + " · " + there + (r.channel === "tv" ? " at home" : " present") + (crowd ? " · " + count(crowd, "crowd home") : "");
}

export type LinePhase = "before" | "deliver" | "observe" | "done";
export interface DeliveryLine { before: number | undefined; deliver: number; observe: number | undefined; phase: LinePhase }

/** The item's own timeline on the run's clock: issued, due, and when its observation ends (the TV airing's end, or the
 *  first time a chat member was present after it arrived, unknown until the run records it), and where `now` stands. */
export function deliveryLine(item: Pick<Transmission, "channel" | "day" | "at" | "minutes" | "issued">, record: TransmissionRecord | undefined, now: number | undefined): DeliveryLine {
  const deliver = runMinute(item);
  const observe = item.channel === "tv" ? deliver + (item.minutes ?? 5) : record?.received.length ? Math.min(...record.received.map((r) => r.minute)) : undefined;
  const phase: LinePhase = now === undefined || now < deliver ? "before" : !record ? "deliver" : observe === undefined || now < observe ? "observe" : "done";
  return { before: item.issued, deliver, observe, phase };
}
