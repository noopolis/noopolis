import { pantryRetrievals } from "./pantry-retrieval.ts";
import { pantryStaple, pantryUnitsPerPackage } from "../behavior/pantry.ts";
import type { BehaviorTrace, GoodsChange } from "./behavior-types.ts";

/** A before/after at the same home and tick is weak corroboration on older runs.
 * Only task ids, labels and quantities let us check the transfer, including concurrent tasks.
 * No pantry contents, prompt text or inferred private intentions enter this report.
 */
export function storageEvidence(trace: BehaviorTrace) {
  const completed = (trace.tasks ?? []).filter(t => t.kind === "completed" && /^unpack (?:all )?groceries\b/i.test(t.label));
  const goods = (trace.stockChanges ?? []).filter(g => g.kind === "unpacked");
  const credits = trace.mind.flatMap(m => m.addition ? [{ t: m.t, seq: m.seq ?? -1, place: m.place, clock: m.clock,
    agent: m.agent, staple: m.addition.staple, item: m.addition.sourceLabel, count: m.addition.count, taskId: m.addition.taskId }] : []);
  const same = (a: { t: number; place: string }, b: { t: number; place: string }) => a.t === b.t && a.place === b.place;
  const total = (rows: readonly { count: number }[]) => rows.reduce((n, r) => n + r.count, 0);
  const batch = (items: readonly Pick<GoodsChange, "count" | "item">[]) => {
    const map = new Map<string, number>();
    for (const row of items) map.set(row.item, (map.get(row.item) ?? 0) + row.count);
    return map;
  };
  const errors: { t: number; clock: string; agent: string; place: string; summary: string }[] = [];
  const referenced = new Set(completed.map(t => t.taskId));
  const rows = completed.map(task => {
    const { taskId, t, clock, seq, agent, place } = task;
    const direct = goods.filter(g => g.taskId && g.taskId === taskId);
    const ledger = credits.filter(g => g.taskId && g.taskId === taskId);
    const identified = task.expectsUnpack || direct.length > 0 || ledger.length > 0;
    const ambiguous = !identified && completed.some(other => other !== task && same(other, task));
    const loose = <T extends { t: number; seq: number; place: string; taskId?: string }>(list: T[]) =>
      ambiguous ? [] : list.filter(g => !g.taskId && same(g, task) && g.seq > seq);
    const packed = identified ? direct : loose(goods).filter(g => g.agent === agent);
    const stored = identified ? ledger : loose(credits);
    const disabled = direct.length > 0 && direct.every(g => g.tracksStock === false);
    const required = identified && !disabled;
    const source = batch(packed), added = batch(stored);
    const conversions = [...source].map(([label, packages]) => ({
      label, packages, expected: packages * pantryUnitsPerPackage(label), credited: added.get(label) ?? 0,
    }));
    const consistent = [...direct, ...ledger].every(e => e.agent === agent && e.seq > seq && same(e, task))
      && ledger.every(g => pantryStaple(g.item) === g.staple)
      && direct.length > 0 && direct.every(g => g.tracksStock === !disabled) && (disabled ? !ledger.length : source.size === added.size
        && conversions.every(c => Number.isSafeInteger(c.expected) && c.credited === c.expected));
    if (identified && !consistent) {
      const reason = conversions.filter(c => c.expected !== c.credited).map(c =>
        c.packages + " × " + c.label + " expected " + c.expected + " pantry units, credited " + c.credited);
      for (const g of ledger) {
        const expected = pantryStaple(g.item);
        if (expected !== g.staple) reason.push(g.item + " stored as " + g.staple + (expected ? ", expected " + expected : ", unknown product"));
      }
      errors.push({ t, clock, agent, place, summary: [taskId + " unpacked items disagree with pantry entries", ...reason].join(" · ") });
    }
    const status = identified ? !consistent ? "conflict" : disabled ? "pantry-off" : "verified" :
      ambiguous ? "ambiguous" : stored.length ? "household-only" : "unverified";
    return { clock, t, agent, place, taskId, status, required, unpackedUnits: total(packed), pantryUnits: total(stored),
      expectedUnits: required ? conversions.reduce((sum, r) => sum + r.expected, 0) : null, conversions: required ? conversions : [] };
  });
  const orphan = new Set<string>();
  for (const e of [...goods, ...credits]) {
    if (!e.taskId || referenced.has(e.taskId) || orphan.has(e.taskId)) continue;
    orphan.add(e.taskId);
    errors.push({ t: e.t, clock: e.clock, agent: e.agent, place: e.place, summary: e.taskId + " inventory change without a completed unpack" });
  }
  const taken = pantryRetrievals(trace, new Set(rows.filter(r => r.status === "verified").map(r => r.taskId)));
  errors.push(...taken.errors);
  return { rows, errors, withdrawals: taken.withdrawals, verified: rows.filter(r => r.status === "verified").length, required: rows.filter(r => r.required).length };
}

export function pantryPickups(storage: ReturnType<typeof storageEvidence>) {
  return new Set(storage.withdrawals.flatMap(e => e.valid && e.pickupSeq !== null ? [e.pickupSeq] : []));
}
