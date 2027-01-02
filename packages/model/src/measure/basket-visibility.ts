import type { BehaviorTrace } from "./behavior-types.ts";

/** Witnesses are fixed when the action succeeds. A later observation needs
 * both the recorded reference and the actual wording. It proves neither
 * attention nor agreement. Older recordings lack an audience entirely. */
export function basketVisibility(trace: BehaviorTrace) {
  const changes = trace.action.filter(a => a.ok && !a.outcomeSource && (a.verb === "pick" || a.verb === "return-item"));
  const ids = new Map<string, number>();
  for (const { sight } of changes) if (sight) ids.set(sight.id, (ids.get(sight.id) ?? 0) + 1);
  const receipts = new Map<string, typeof trace.sense>();
  for (const w of trace.sense) for (const id of new Set(w.sightIds)) {
    if (!ids.has(id)) continue;
    const list = receipts.get(id) ?? [];
    list.push(w);
    receipts.set(id, list);
  }
  const rows = [], unexpected = [];
  let recorded = 0;
  for (const a of changes) {
    const { sight, seq } = a;
    if (!sight || !a.agent || !a.item || !sight.note.includes(a.item) || !a.place || seq === undefined || ids.get(sight.id) !== 1
      || sight.by.includes(a.agent) || new Set(sight.by).size !== sight.by.length) continue;
    recorded++;
    const end = trace.sessionStarts?.find(n => n > seq) ?? Infinity;
    const pending = new Set(receipts.get(sight.id));
    for (const viewer of sight.by) {
      const next = trace.sense.find(w => w.agent === viewer && w.seq !== undefined && w.seq > seq && w.seq < end);
      const timely = next && next.t >= a.t && next.t - a.t <= 120 && next.place === a.place;
      const shown = timely && next.promptRecorded && next.sightIds
        ? next.sightIds.filter(id => id === sight.id).length === 1 && next.text.includes(sight.note) : null;
      if (timely) pending.delete(next);
      rows.push({ agent: a.agent, viewer, item: a.item, picked: a.verb === "pick", place: a.place,
        earlier: a.t, t: timely ? next.t : a.t, shown });
    }
    for (const w of pending) {
      const reason = !sight.by.includes(w.agent) ? "not present" : w.t < a.t || (w.seq ?? 0) <= seq ? "before action"
        : w.place !== a.place ? "elsewhere" : "later decision";
      unexpected.push({ viewer: w.agent, agent: a.agent, earlier: Math.min(w.t, a.t), t: Math.max(w.t, a.t), reason });
    }
  }
  return { changes: changes.length, recorded, shown: rows.filter(r => r.shown).length, rows, unexpected };
}
