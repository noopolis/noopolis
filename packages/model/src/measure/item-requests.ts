import { traceStart } from "./activity-evidence.ts";
import { itemKey, matchingItem, requestLanguage } from "./request-language.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import type { transferEvidence } from "./interaction-continuity.ts";
import { availableTo } from "./hearing-evidence.ts";

type Transfers = ReturnType<typeof transferEvidence>;
type Delivery = { line: string; to: string; status: string; presentedAfterSec: number | null };
const after = (event: { t: number; seq?: number }, earlier: { t: number; seq?: number }) =>
  event.t > earlier.t || (event.t === earlier.t && (event.seq ?? 0) > (earlier.seq ?? 0));
export function itemRequests(trace: BehaviorTrace, transfers: Transfers, directed: readonly Delivery[]) {
  const end = traceStart(trace) + trace.durationSec;
  const requests = trace.speech.flatMap(s => {
    if (s.kind !== "say") return [];
    const to = s.to || (s.called?.length === 1 ? s.called[0] : undefined);
    const request = to && requestLanguage(s.text);
    return request && to ? [{ s, ...request, to }] : [];
  });
  return requests.map(({ s, item, form, to }, i) => {
    const again = requests.slice(i + 1).find(r => r.s.agent === s.agent && itemKey(r.item) === itemKey(item))?.s;
    const stop = Math.min(end, again?.t ?? Infinity, s.t + 1800);
    const during = (row: { t: number; seq?: number }) => after(row, s) && row.t < stop;
    const address = directed.find(d => s.line && d.line === s.line && d.to === to);
    const addressed = trace.speech.filter(row => row.kind === "say" && row.agent !== s.agent && during(row)
      && (row.to === s.agent || row.called?.includes(s.agent)) && row.t >= availableTo(s, row.agent));
    // Keep distinct, subsequent remarks about the object (including corrections or
    // refusals). A nearby directed line by itself is weak evidence of an answer.
    const answer = addressed[0];
    const noun = itemKey(item).split(" ").at(-1);
    const laterMentions = addressed.slice(1).filter(r => r.agent === to && r.text.split(/[^\p{L}\p{N}]+/u).some(w => itemKey(w) === noun))
      .map(r => ({ t: r.t, clock: r.clock, agent: r.agent, text: r.text, heard: r.heardBy?.[s.agent] ?? null }));
    const actions = (trace.transfers ?? []).filter(row => during(row) && matchingItem(row.item, item));
    const receipts = actions.filter(r => r.kind === "take" && r.agent === s.agent);
    const linked = receipts.flatMap(r => {
      if (transfers.inconsistent.some(e => e.seq === r.seq || (r.transferId && r.transferId === e.transferId))) return [];
      const source = transfers.records.find(record => record.receiptSeq === r.seq);
      const opened = transfers.openingPickups.some(e => e.seq === r.seq);
      if (!source && !opened) return [];
      const tool = transfers.portable.tools.find(t => t.id === r.itemId);
      if (tool && !tool.steps.some(step => step.seq === r.seq)) return [];
      if (!tool && /^(?:entry|placed)\//.test(r.itemId ?? "")) return [];
      return [{ t: r.t, clock: r.clock, item: r.item, id: r.itemId ?? null,
        via: opened ? "self-pickup" : source?.kind === "leave-item" ? "surface" : "direct",
        from: source?.agent ?? null, fromAddressee: source?.agent === to, sourceAfterRequest: source ? after(source, s) : null }];
    })[0];
    const offer = actions.find(e => e.kind === "hand" && e.to === s.agent);
    const deposit = actions.find(e => e.kind === "leave-item" && e.agent !== s.agent && (e.agent === to || (s.place && e.place === s.place)));
    const attempted = trace.action.filter(a => during(a) && (a.verb === "hand" || a.verb === "take") && !a.ok
      && (a.agent === s.agent || a.agent === to || (s.place && a.place === s.place)) && matchingItem(a.item, item));
    return { t: s.t, clock: s.clock, agent: s.agent, to, form, place: s.place, line: s.line ?? null, item,
      hearing: s.heardBy?.[to] ?? null, delivery: address?.status ?? "unknown", presentedAfterSec: address?.presentedAfterSec ?? null,
      laterMentions, firstAddressBack: answer ? { agent: answer.agent, text: answer.text, t: answer.t, clock: answer.clock, heard: answer.heardBy?.[s.agent] ?? null } : null,
      observedAfterSec: stop - s.t, stop: stop === end ? "recording-ended" : stop === again?.t ? "asked-again" : "30-minutes",
      receipt: linked ?? null, offer: offer?.clock ?? null, deposit: deposit?.clock ?? null, unsuccessfulAttempts: attempted.length,
      status: linked ? linked.via : receipts.length ? "unverified-pickup" : offer ? "offered" : deposit ? "left-on-surface" : "no-recorded-receipt" };
  });
}
