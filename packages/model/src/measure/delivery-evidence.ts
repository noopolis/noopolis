import type { BehaviorTrace, TransferEvent } from "./behavior-types.ts";

const str = (v: unknown) => typeof v === "string" ? v.trim() : "";
export function readDeliveryStock(snapshots: readonly Record<string, unknown>[]) {
  const items = snapshots[0]?.items;
  if (snapshots.length !== 1 || !Array.isArray(items)) return [{ owner: "", item: "", forAgent: "", count: 0 }];
  return (items as unknown[]).map(v => {
    const row = v && typeof v === "object" ? v as Record<string, unknown> : {};
    return { owner: str(row.owner), item: str(row.item), forAgent: str(row.forAgent), count: typeof row.count === "number" ? row.count : 0 };
  });
}

/** Check the available quantity for a named delivery. An offer leaves the goods
 * with the giver. A deposit moves them off the person and into that single drop. */
export function deliveryEvidence(trace: BehaviorTrace, receipts: Map<TransferEvent, TransferEvent>, retrieved: ReadonlySet<number>) {
  const held = new Map<string, number>(), deposits = new Map<string, number>();
  const invalid = new Set<TransferEvent>();
  const errors: { clock: string; agent: string; place: string; summary: string }[] = [];
  const result = () => ({ recorded: !!trace.openingDeliveries, checked, errors, invalid });
  const key = (owner: string, item: string, who: string) => JSON.stringify([owner, item, who]);
  const valid = (n: number) => Number.isSafeInteger(n) && n > 0;
  const add = (k: string, n: number) => held.set(k, (held.get(k) ?? 0) + n);
  let checked = 0;
  if (!trace.openingDeliveries) {
    if (trace.action.some(a => a.checkout?.marks) && trace.stockChanges?.some(g => g.forAgent)) {
      errors.push({ agent: "", place: "", clock: trace.startClock, summary: "missing opening delivery stock" });
    }
    return result();
  }
  for (const { owner, item, forAgent, count } of trace.openingDeliveries) {
    if (owner && item && forAgent && valid(count)) add(key(owner, item, forAgent), count);
    else errors.push({ agent: owner, place: "", clock: trace.startClock, summary: "invalid opening delivery stock" });
  }
  const sources = new Map([...receipts].map(([source, take]) => [take, source]));
  const rows = [...trace.stockChanges ?? [], ...trace.transfers ?? []].sort((a, b) => a.seq - b.seq);
  for (const e of rows) {
    if (!e.forAgent) continue;
    const { item, forAgent, agent, count, kind, place, clock } = e;
    const k = key(agent, item, forAgent);
    if (kind === "purchased") { add(k, e.count); continue; }
    checked++;
    const quantity = count ?? 0;
    const bad = () => {
      if ("transferId" in e) invalid.add(e);
      else errors.push({ clock, agent, place, summary: "unpacked more " + item + " for " + forAgent + " than held" });
    };
    if (!valid(quantity)) { bad(); continue; }
    if (kind === "take") {
      if (retrieved.has(e.seq)) { add(k, quantity); continue; }
      const prior = sources.get(e);
      if (!prior || invalid.has(prior)) { bad(); continue; }
      if (prior.kind === "leave-item") {
        if (!e.transferId || deposits.get(e.transferId) !== quantity) { bad(); continue; }
        deposits.delete(e.transferId);
      } else {
        const original = key(prior.agent, item, forAgent);
        if (prior.agent === agent || (held.get(original) ?? 0) < quantity) { bad(); continue; }
        add(original, -quantity);
      }
      add(k, quantity);
    } else {
      if ((held.get(k) ?? 0) < quantity) { bad(); continue; }
      if (kind === "hand") continue;
      add(k, -quantity);
      if (kind === "leave-item") deposits.set(e.transferId, quantity);
    }
  }
  return result();
}
