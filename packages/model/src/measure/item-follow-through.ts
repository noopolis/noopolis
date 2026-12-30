import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, GoodsChange } from "./behavior-types.ts";

type Where = Pick<GoodsChange, "t" | "seq" | "clock" | "agent" | "place">;
type Position = "purchased" | "deposited" | "received" | "unpacked" | "retrieved" | "drunk";
type Step = Where & { kind: Position; taskId?: string; spot?: string; transferId?: string };
interface Batch {
  forAgent?: string; item: string; count: number; note: string; source: "ledger" | "printed" | "cup";
  steps: Step[]; owner: string; deposit: string; ambiguous: boolean;
}
const validCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const norm = (s: string) => s.trim().toLowerCase().normalize("NFC");
const position = (row: Where): Where => ({ agent: row.agent, place: row.place, clock: row.clock, t: row.t, seq: row.seq });

/** Older records only have a printed basket. Retain that weaker provenance. */
export function stockChange(ev: Readonly<Record<string, unknown>>, point: Where): GoodsChange[] {
  const unpack = ev.kind === "unpacked";
  if (!unpack && !(ev.kind === "bank" && typeof ev.action === "string" && /^pay basket\b/i.test(ev.action))) return [];
  if (Array.isArray(ev.goods)) {
    const changes: GoodsChange[] = [];
    for (const value of ev.goods as unknown[]) {
      if (!value || typeof value !== "object") continue;
      const item = value as Record<string, unknown>;
      if (validCount(item.count) && typeof item.label === "string" && item.label) {
        changes.push({ ...point, kind: unpack ? "unpacked" : "purchased", item: item.label, count: item.count,
          ...(typeof item.forAgent === "string" && item.forAgent && { forAgent: item.forAgent }),
          ...(!unpack && validCount(item.unitPrice) && { unitPrice: item.unitPrice }),
          ...(!unpack && typeof item.reserved === "boolean" && { reserved: item.reserved }),
          ...(unpack && typeof ev.taskId === "string" && { taskId: ev.taskId }),
          ...(unpack && typeof ev.tracksStock === "boolean" && { tracksStock: ev.tracksStock }),
          source: "ledger", note: typeof item.note === "string" ? item.note : "" });
      }
    }
    return changes;
  }
  if (unpack || typeof ev.item !== "string" || !ev.item) return [];
  return ev.item.split(/,\s*/u).flatMap(text => {
    const match = /^(?:(\d+)x |reserved )?(.+?)(?: \(([^)]+)\))?$/u.exec(text);
    const count = Number(match?.[1] ?? 1);
    return match?.[2] && validCount(count) ? [{ ...point, kind: "purchased", item: match[2], count, source: "printed", note: match[3] ?? "" }] : [];
  });
}

/** Goods of one label stack. Match by holder, label, quantity and event order.
 * The timeline supports "a matching item was taken", never proof that two same-labelled units were identical.
 */
export function followItems(trace: BehaviorTrace, transfers: readonly { receiptSeq: number | null }[], retrieved: ReadonlySet<number>) {
  const end = traceStart(trace) + trace.durationSec;
  const batches: Batch[] = [];
  const received = new Set(transfers.map(t => t.receiptSeq));
  const drinks = trace.action.filter(a => a.verb === "use" && a.ok && a.outcomeSource === "explicit"
    && /^drink$/iu.test(a.requestedAction ?? "")).map(a => ({
      ...a, seq: a.seq ?? 0, kind: "drunk" as const, count: 1,
      item: /^cup of /iu.test(a.item) ? a.item : "cup of " + a.item,
    }));
  const changes = [...trace.stockChanges ?? [], ...trace.transfers ?? [], ...drinks];
  for (const e of changes.sort((a, b) => a.t - b.t || a.seq - b.seq)) {
    if (e.kind === "purchased") {
      batches.push({ ...(e.forAgent && { forAgent: e.forAgent }), item: e.item, note: e.note, source: e.source, count: e.count, ambiguous: false,
        owner: e.agent, deposit: "", steps: [{ ...position(e), kind: e.kind }] });
      continue;
    }
    if (e.kind === "hand") continue; // The giver still holds it.
    const taking = e.kind === "take";
    const back = taking && retrieved.has(e.seq);
    if (taking && !back && !received.has(e.seq)) continue;
    const delivery = "forAgent" in e ? e.forAgent : undefined;
    const matching = batches.filter(b => b.forAgent === delivery && norm(b.item) === norm(e.item) &&
      (back ? b.steps.at(-1)?.kind === "unpacked" && b.steps.at(-1)?.taskId === e.pantryTask && b.steps.at(-1)?.place === e.place
        : taking ? e.from ? b.owner === e.from : !!e.transferId && b.deposit === e.transferId : b.owner === e.agent));
    const kind = back ? "retrieved" : e.kind === "take" ? "received" : e.kind === "leave-item" ? "deposited" : e.kind;
    const step: Step = { ...position(e), kind, ...(e.kind === "unpacked" && e.taskId && { taskId: e.taskId }), ...("transferId" in e && { transferId: e.transferId, spot: e.spot }) };
    let left = e.count ?? 1;
    // An indistinguishable choice also affects what is left in the bag.
    if (matching.length > 1) for (const b of matching) b.ambiguous = true;
    for (const b of matching) {
      if (left <= 0) break;
      if (left < b.count) {
        batches.push({ ...b, count: b.count - left, steps: [...b.steps] });
        b.count = left;
      }
      left -= b.count;
      b.steps.push(step);
      b.owner = taking ? e.agent : "";
      b.deposit = e.kind === "leave-item" ? e.transferId : "";
    }
    if (left > 0 && taking && /^cup of /iu.test(e.item)) {
      batches.push({ item: e.item, note: "", source: "cup", count: left, ambiguous: false,
        owner: e.agent, deposit: "", steps: [step] });
    }
  }
  return batches.map(({ item, count, source, note, ambiguous, steps }) => {
    const last = steps.at(-1), first = steps[0];
    return { item, count, note, source, ambiguous, steps, last: last?.kind, elapsedSec: (last?.t ?? end) - (first?.t ?? end),
      observedAfterSec: end - (last?.t ?? end) };
  });
}
