import type { BehaviorTrace, evaluateBehaviorPack } from "@noopolis/model";

type Control = { name: string; change(t: BehaviorTrace): boolean };

/** Deliberately preserve what happened while changing the recording's representation. */
export const equivalents: Control[] = [
  { name: "same events a day later", change(t) {
    if (t.startSec === undefined) return false;
    t.startSec += 86400;
    for (const rows of [t.state, t.sense, t.action, t.mind, t.tasks, t.transfers, t.stockChanges, t.textPresentations, t.drafts, t.publicSounds, t.speech]) {
      for (const row of rows ?? []) row.t += 86400;
    }
    for (const line of t.speech) if (line.endSec !== undefined) line.endSec += 86400;
    return true;
  } },
  { name: "split identical body spans", change(t) {
    if (!t.body) return false;
    const size = t.body.spans.length;
    t.body.spans = t.body.spans.flatMap(s => {
      const mid = Math.floor((s.end + s.begin) / 2);
      return mid > s.begin ? [{ ...s, end: mid }, { ...s, begin: mid }] : [s];
    });
    return size !== t.body.spans.length;
  } },
  { name: "rename message identifiers", change(t) {
    if (!t.textPresentations?.some(e => e.messageId)) return false;
    for (const e of [...t.textPresentations, ...t.drafts ?? [], ...t.speech]) if (e.messageId) e.messageId += "-renamed";
    return true;
  } },
  { name: "rename inbox result identifiers", change(t) {
    if (!t.textPresentations?.some(e => e.readId)) return false;
    for (const row of t.textPresentations) if (row.readId) row.readId += "-renamed";
    for (const a of t.action) if (a.read?.id) a.read.id += "-renamed";
    return true;
  } },
  { name: "rename handoff identifiers", change(t) {
    if (!t.transfers?.some(e => e.transferId)) return false;
    for (const e of t.transfers) if (e.transferId) e.transferId += "-renamed";
    return true;
  } },
  { name: "rename inventory identifiers", change(t) {
    if (!t.portableStock?.length) return false;
    const known = new Set(t.portableStock.map(e => e.id));
    for (const item of t.portableStock) item.id += "-renamed";
    for (const e of t.tasks ?? []) {
      if (e.toolId && known.has(e.toolId)) e.toolId += "-renamed";
      if (e.materialId && known.has(e.materialId)) e.materialId += "-renamed";
    }
    for (const e of t.transfers ?? []) {
      if (e.openingItem && known.has(e.openingItem)) e.openingItem += "-renamed";
      if (e.itemId && known.has(e.itemId)) e.itemId += "-renamed";
    }
    return true;
  } },
  { name: "reverse itemized receipt order", change(t) {
    const goods = t.stockChanges;
    if (!goods?.some((row, i) => row.kind === "purchased" && goods[i + 1]?.seq === row.seq)) return false;
    t.stockChanges = goods.toReversed().sort((a, b) => a.seq - b.seq);
    return true;
  } },
];

/** A harmless edit should preserve each gate and its coverage even if another gate already fails. */
export function readings(report: ReturnType<typeof evaluateBehaviorPack>) {
  return JSON.stringify([report.passed, report.missingEvidence, report.failedGates,
    report.results.map(r => [r.id, r.status, r.samples, r.measured, r.violations])]);
}
