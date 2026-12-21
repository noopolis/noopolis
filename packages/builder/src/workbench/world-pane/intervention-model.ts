// The V33 Interventions pages (Design-Board v33 broadcast, message, schedule, chattime, queued, sentchat) as plain
// data: what the designer drafts, when it falls on the run's clock and what the run's ledger says happened to it.
import type { Society } from "@noopolis/model";
import { buildingChats, runMinute, transmissionLedger, transmissionProblem, transmissionQueue, type SimEvent, type Transmission,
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

/** Which issued report a dispatch carries (shared evidence services/SOURCE-ISSUE.md): the issue's id for the run, the
 *  tick that issued it and who issued it. A dispatch typed by hand has none. */
export interface SourceIssue { id: string; tick: number; issuer: string }
/** A dispatch: a scheduled transmission, with the issue it carries when it carries one. */
export type Dispatch = Transmission & { sourceIssue?: SourceIssue };
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
/** The issue a saved dispatch carries, when it carries a well-formed one; old saves and hand-typed ones carry none. */
export function sourceIssueOf(t: Transmission): SourceIssue | undefined {
  const s: unknown = (t as Dispatch).sourceIssue;
  return isRecord(s) && typeof s.id === "string" && typeof s.issuer === "string" && Number.isInteger(s.tick) ? { id: s.id, tick: Number(s.tick), issuer: s.issuer } : undefined;
}
/** An issued report handed to the forms: its text, sender, identity and the run minute it was issued. */
export interface IssueSeed { text: string; sender: string; issue: SourceIssue; issued: number }

export interface Draft {
  channel: TransmissionChannel; text: string; sender: string; building: string; at: string; minutes: number;
  /** The issued report this draft carries, kept with its genuine issue minute. */
  source?: { issue: SourceIssue; issued: number };
}

export const CHANNEL_NAME: Record<TransmissionChannel, string> = { tv: "City TV", chat: "Building chat" };
const SENDER: Record<TransmissionChannel, string> = { tv: "City newsroom", chat: "Residents' association" };

export const clockText = (minute: number): string => {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const clockMinute = (at: string): number => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));

/** A fresh draft: the next whole hour after now on the run's clock, the first building chat; an issued report's text,
 *  sender and identity when one is handed over, so nothing needs typing. */
export function newDraft(society: Society, channel: TransmissionChannel, now: number | undefined, seed?: IssueSeed): Draft {
  const next = now === undefined ? 19 * 60 : Math.floor(now / 60 + 1) * 60;
  const draft: Draft = { channel, text: "", sender: SENDER[channel], building: buildingChats(society)[0]?.building ?? "", at: clockText(next), minutes: 5 };
  return seed ? { ...draft, text: seed.text, sender: seed.sender, source: { issue: seed.issue, issued: seed.issued } } : draft;
}

/** The run minute a draft counts as issued: its report's own issue, else now. */
export const draftIssued = (draft: Draft, now: number | undefined): number | undefined => draft.source?.issued ?? (now === undefined ? undefined : Math.floor(now));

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

/** The dispatch a draft makes, with a stable id unique in the queue, or why the draft is not ready. */
export function draftDispatch(society: Society, draft: Draft, now: number | undefined): Dispatch | string {
  if (!draft.text.trim()) return "Write the message first.";
  if (now === undefined) return "Start the session to schedule on its clock.";
  if (draft.channel === "chat" && !draft.building) return "Choose a building chat.";
  const day = draftDay(draft.at, now), queue = transmissionQueue(society);
  const start = (society.liveSession?.startMinute ?? 0);
  if (day * 1440 + clockMinute(draft.at) < start) return "Choose a time after the session starts.";
  const base = draft.channel + "-" + (day ? "d" + day + "-" : "") + draft.at.replace(":", "");
  let id = base;
  for (let n = 2; queue.some((t) => t.id === id); n++) id = base + "-" + n;
  const dispatch: Dispatch = { id, channel: draft.channel, ...(day ? { day } : {}), at: draft.at, text: draft.text.trim(), sender: draft.sender.trim() || SENDER[draft.channel],
    ...(draft.channel === "chat" ? { building: draft.building } : { minutes: draft.minutes }), issued: draftIssued(draft, now) ?? Math.floor(now),
    ...(draft.source && { sourceIssue: draft.source.issue }) };
  return dispatch;
}

/** The dispatch a draft schedules once the schedule's own check takes it, or why it cannot be scheduled yet. A
 *  schedule that does not keep an issue's identity yet is named, never worked around by dropping the identity. */
export function draftTransmission(society: Society, draft: Draft, now: number | undefined): Dispatch | string {
  const dispatch = draftDispatch(society, draft, now);
  const problem = typeof dispatch === "string" ? dispatch : transmissionProblem(dispatch);
  return typeof dispatch === "string" || !problem ? dispatch : dispatch.sourceIssue ? "This build's schedule cannot keep the bulletin's issue yet." : problem;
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
/** A row's line; while a fuller session catches up (`provisional`) it gives no counts, which may still change. */
export function rowSummary(row: QueueRow, provisional = false): string {
  const r = row.record;
  if (!r) return "Waiting · due " + clockText(row.due);
  if (provisional) return "Sent " + clockText(r.sent) + " · counting, the whole city is still catching up";
  const there = new Set(r.received.map((x) => x.person)).size, people = new Set(r.delivered.map((x) => x.person)).size;
  const reach = r.channel === "tv" ? count(new Set(r.delivered.map((x) => x.place)).size, "home") + " · " + count(people, "resident") : count(people, "phone");
  return "Sent " + clockText(r.sent) + " · " + reach + " · " + there + (r.channel === "tv" ? " at home" : " present") + (r.crowd.length ? " · " + count(r.crowd.length, "crowd home") : "");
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
