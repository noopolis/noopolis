import { requiresBothHands } from "../bundles/home-equipment.ts";
import type { BehaviorTrace, TransferEvent } from "./behavior-types.ts";

/** A tool can be identified across placements. A label alone cannot tell us
 * whether the giver kept a second portion or a second copy of an item. */
export function putDownOrBusy(trace: BehaviorTrace, offer: TransferEvent, before: number) {
  const follows = (e: { seq: number; agent: string }) =>
    e.agent === offer.agent && e.seq > offer.seq && e.seq < before;
  const put = offer.itemId && trace.transfers?.find(e => follows(e)
    && e.kind === "leave-item" && e.itemId === offer.itemId);
  const busy = trace.tasks?.find(e => follows(e) && e.kind === "start"
    && (requiresBothHands(e.prop ?? "", e.action ?? "")
      || (e.label === "use laptop desk" && !!e.toolId && e.toolId === offer.itemId)));
  if (put && (!busy || put.seq < busy.seq)) return { seq: put.seq, reason: "set down" as const };
  if (busy) return { seq: busy.seq, reason: "hands occupied" as const };
}

/** Observe withdrawals by the giver within one decision. Another decision
 * in the same clock second is a new opportunity. A wake proves neither
 * perception nor willingness to accept, and a missing end is unscored. */
export function offerWindows(trace: BehaviorTrace, receipts: ReadonlyMap<TransferEvent, TransferEvent>) {
  const offers = (trace.transfers ?? []).filter(e => e.kind === "hand" && e.to);
  const decisions = trace.mind.filter(e => e.kind === "decision");
  const windows = [];
  for (const offer of offers) {
    const { agent, t, seq, to, item } = offer;
    const own = (e: { agent: string; t: number }) => agent === e.agent && t === e.t;
    const wake = trace.sense.findLast(e => own(e) && e.seq !== undefined && e.seq < seq)?.seq;
    const end = decisions.find(e => own(e) && e.seq !== undefined && e.seq > seq)?.seq;
    if (wake === undefined || end === undefined
      || decisions.some(e => own(e) && e.seq !== undefined && e.seq > wake && e.seq < seq)
      || trace.sense.some(e => own(e) && (e.seq === undefined || (e.seq > seq && e.seq < end)))) continue;
    const before = Math.min(end, receipts.get(offer)?.seq ?? end);
    const pause = putDownOrBusy(trace, offer, before);
    const move = trace.state.find(e => own(e) && (e.kind === "go" || e.kind === "spot")
      && e.seq !== undefined && e.seq > seq && e.seq < before)?.seq;
    const withdrawal = move !== undefined && (!pause || move < pause.seq)
      ? { seq: move, reason: "moved" as const } : pause;
    const next = trace.sense.find(e => e.agent === to && e.seq !== undefined && e.seq > seq);
    const spoke = trace.speech.some(e => own(e) && e.kind === "say" && e.seq !== undefined && e.seq > seq && e.seq < end);
    const sameLabel = trace.transfers?.some(e => own(e) && e.kind === "leave-item" && e.seq > seq && e.seq < before
      && e.item === item && (!offer.itemId || !e.itemId)) ?? false;
    windows.push({ agent, to, item, earlier: t, t, seq, end, spoke, sameLabel, withdrawal,
      nextWakeSec: next ? next.t - t : null,
      recipientWoke: next?.seq !== undefined && next.seq < (withdrawal?.seq ?? before) });
  }
  const withdrawn = windows.filter(w => w.withdrawal);
  return { windows, withdrawn, totals: {
    offers: offers.length, measured: windows.length, spoke: windows.filter(w => w.spoke).length,
    ambiguousDeposits: windows.filter(w => w.sameLabel).length,
    moved: withdrawn.filter(w => w.withdrawal?.reason === "moved").length,
    putDown: withdrawn.filter(w => w.withdrawal?.reason === "set down").length,
    occupied: withdrawn.filter(w => w.withdrawal?.reason === "hands occupied").length,
    withoutWake: withdrawn.filter(w => !w.recipientWoke).length,
  } };
}
