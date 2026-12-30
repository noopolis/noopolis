import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { transferEvidence } from "./interaction-continuity.ts";
import { availableTo } from "./hearing-evidence.ts";

type Transfers = ReturnType<typeof transferEvidence>;
type Delivery = { line: string; to: string; status: string; presentedAfterSec: number | null };
const normalize = (text: string) => text.toLowerCase().normalize("NFC").replace(/coloured/g, "colored")
  .replace(/['’]s\b/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/s$/u, "");
const concrete = /^(?:(?:colored|colour|red|blue|green|black|white|drawing|shopping|paper|plastic|cloth|face|clean|spare|house|car|front door|kitchen|sewing) )?(?:pencils?|pens?|crayons?|markers?|books?|notebooks?|keys?|bags?|totes?|masks?|cups?|mugs?|plates?|glasses|forks?|spoons?|knives|scissors|tape|towels?|phones?|chargers?|bottles?|water|milk|coffee|tea|bread|butter|salt|sugar|rice|flour|eggs?|tickets?)$/iu;

/** A deliberately narrow screen for direct requests for a named object. No pronoun resolution,
 * inferred promises, scoring based on intent, or attribution of a later event to the request. */
function namedObject(s: SpeechEvent) {
  if (s.kind !== "say" || !(s.to || s.called?.length === 1)) return;
  const question = /\b(?:can|could|will|would) you (?:please )?(?:pass|hand|bring|fetch|get|give|grab|reach) (?:me )?(?:(?:the|an?|my|our|your|some) )?([^?!.;,]{1,42}?)(?: (?:down|over|here|for me|to me))?(?:,? please)?\s*\?/iu.exec(s.text);
  if (!question?.[1] || !concrete.test(question[1])) return;
  return question[1].toLowerCase();
}

const after = (event: { t: number; seq?: number }, earlier: { t: number; seq?: number }) =>
  event.t > earlier.t || (event.t === earlier.t && (event.seq ?? 0) > (earlier.seq ?? 0));
const matches = (item: string, name: string) => {
  const label = normalize(item), noun = normalize(name);
  return label === noun || label.endsWith(" " + noun);
};

export function itemRequests(trace: BehaviorTrace, transfers: Transfers, directed: readonly Delivery[]) {
  const end = traceStart(trace) + trace.durationSec;
  const requests = trace.speech.flatMap(s => {
    const item = namedObject(s);
    const to = s.to || s.called?.[0];
    return item && to ? [{ s, item, to }] : [];
  });
  return requests.map(({ s, item, to }, i) => {
    const again = requests.slice(i + 1).find(r => r.s.agent === s.agent && normalize(r.item) === normalize(item))?.s;
    const stop = Math.min(end, again?.t ?? Infinity, s.t + 1800);
    const during = (row: { t: number; seq?: number }) => after(row, s) && row.t < stop;
    const address = directed.find(d => s.line && d.line === s.line && d.to === to);
    const answer = trace.speech.find(row => row.kind === "say" && row.agent !== s.agent && during(row)
      && (row.to === s.agent || row.called?.includes(s.agent)) && row.t >= availableTo(s, row.agent));
    const actions = (trace.transfers ?? []).filter(row => during(row) && matches(row.item, item));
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
    const deposit = actions.find(e => e.kind === "leave-item" && e.agent !== s.agent);
    const attempted = trace.action.filter(a => during(a) && (a.verb === "hand" || a.verb === "take") && !a.ok && matches(a.item, item));
    return { t: s.t, clock: s.clock, agent: s.agent, to, place: s.place, line: s.line ?? null, item,
      hearing: s.heardBy?.[to] ?? null, delivery: address?.status ?? "unknown", presentedAfterSec: address?.presentedAfterSec ?? null,
      firstAddressBack: answer ? { agent: answer.agent, t: answer.t, clock: answer.clock, heard: answer.heardBy?.[s.agent] ?? null } : null,
      observedAfterSec: stop - s.t, stop: stop === end ? "recording-ended" : stop === again?.t ? "asked-again" : "30-minutes",
      receipt: linked ?? null, offer: offer?.clock ?? null, deposit: deposit?.clock ?? null, unsuccessfulAttempts: attempted.length,
      status: linked ? linked.via : receipts.length ? "unverified-pickup" : offer ? "offered" : deposit ? "left-on-surface" : "no-recorded-receipt" };
  });
}
