import { readItemRef } from "../bundles/items.ts";
import type { BehaviorTrace } from "./behavior-types.ts";

/** The engine logs the physical transfer, then the verb result. An identified
 * transfer can balance on both sides and still be the wrong pile of cash. */
export function cashEvidence(trace: BehaviorTrace) {
  const errors: { agent: string; clock: string; place: string; summary: string }[] = [];
  const records = [];
  let unknown = 0;
  const physical = (trace.transfers ?? []).filter(r => /^cash \d+$/iu.test(r.item));
  for (const r of physical) {
    const amount = readItemRef(r.item).count;
    if (!Number.isSafeInteger(amount) || amount <= 0 || (r.count !== undefined && r.count !== amount)) {
      errors.push({ agent: r.agent, clock: r.clock, place: r.place, summary: "Cash label disagrees with recorded count or has an invalid amount" });
    }
  }
  const previous = new Map<string, number>();
  for (const v of trace.action) {
    if ((v.verb !== "take" && v.verb !== "hand") || v.seq === undefined) continue;
    const { agent, seq, clock, place } = v;
    const lower = previous.get(agent) ?? -1;
    previous.set(agent, seq);
    if (!v.ok || v.outcomeSource !== "explicit" || !/\d/u.test(v.item)) continue;
    const request = readItemRef(v.item);
    if (request.label !== "cash") continue;
    const candidates = physical.filter(r => r.agent === agent && r.t === v.t && r.seq > lower && r.seq < seq
      && (v.verb === "take" ? r.kind === "take" : r.kind !== "take"));
    const [r] = candidates;
    if (!r || candidates.length !== 1) { unknown++; continue; }
    const amount = readItemRef(r.item).count;
    records.push({ t: v.t, clock, agent, place, kind: r.kind, requested: request.count, amount, transferId: r.transferId });
    if (request.count !== amount) errors.push({ agent, clock, place,
      summary: `Requested cash ${request.count} but recorded ${r.kind} of cash ${amount}` });
  }
  return { records, unknown, checked: records.length + physical.filter(p => p.count !== undefined).length, errors };
}
