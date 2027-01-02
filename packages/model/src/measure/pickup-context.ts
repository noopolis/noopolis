import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, TaskEvent } from "./behavior-types.ts";
import { pickupRenewals } from "./pickup-renewals.ts";
import { proposedPickups } from "./proposed-pickups.ts";

type Line = ReturnType<typeof proposedPickups>["rows"][number];
const before = (t: number, seq: number | undefined, time: number, sequence: number | undefined) =>
  t < time || (t === time && seq !== undefined && sequence !== undefined && seq < sequence);

const key = (t: TaskEvent) => JSON.stringify([t.agent, t.place, t.action, t.taskId]);
const activity = (item: string) => {
  const drink = /^(?:cup of )?(coffee|tea|mate)$/u.exec(item)?.[1];
  return drink ? "make " + drink : /^snacks?$/u.test(item) ? "get snack" : null;
};

/** Getting a snack can use a named ingredient without ever transferring it.
 * Keep this separate from receipts. Do not infer that the speaker fulfilled
 * an obligation, or that a repetition was unnecessary. */
export function pickupContext(trace: BehaviorTrace) {
  const original = proposedPickups(trace), cutoff = traceStart(trace) + trace.durationSec;
  const tasks = trace.tasks ?? [];
  const starts = tasks.filter(t => t.kind === "start");
  const ends = new Map(tasks.filter(t => t.taskId && t.kind !== "start").map(t => [key(t), t]));
  const seen = new Set<number>(), done = new Set<number>();
  const later = new Map<string, Line>();
  let repeatedItems = 0, repeatedWithoutResult = 0;
  const rows = original.rows.slice().reverse().map(r => {
    const items = r.items.map(i => {
      const target = activity(i.item);
      const id = JSON.stringify([r.agent, i.item]);
      const next = later.get(id);
      later.set(id, r);
      const repeat = next && before(r.earlier, r.seq, next.earlier, next.seq) && next.earlier - r.earlier <= 300 ? next : null;
      const within = (e: TaskEvent) => e.t < cutoff && e.t - r.earlier <= 300;
      const related = starts.flatMap(t => {
        if (t.agent !== r.agent || !within(t) || !before(r.earlier, r.seq, t.t, t.seq)) return [];
        const via = target && t.action === target ? "activity" : t.ingredient === i.item ? "ingredient" : null;
        if (!via) return [];
        const end = ends.get(key(t));
        const terminal = end && before(t.t, t.seq, end.t, end.seq) && within(end) ? end : undefined;
        seen.add(t.seq);
        if (terminal?.kind === "completed") done.add(t.seq);
        return [{ via, action: t.action ?? t.label, taskId: t.taskId, t: t.t, seq: t.seq, afterSec: t.t - r.earlier,
          status: terminal?.kind ?? "unobserved", endAfterSec: terminal ? terminal.t - r.earlier : null,
          end: terminal ? { t: terminal.t, seq: terminal.seq } : null }];
      });
      if (!repeat) return { ...i, related, again: null };
      const results = [i.pickup, i.selection, i.purchase, ...related.filter(t => t.status === "completed").map(t => t.end)];
      const beforeResult = !results.some(e => e && before(e.t, e.seq, repeat.earlier, repeat.seq));
      repeatedItems++;
      if (beforeResult) repeatedWithoutResult++;
      return { ...i, related, again: { t: repeat.earlier, seq: repeat.seq, afterSec: repeat.earlier - r.earlier, beforeResult } };
    });
    return { ...r, items };
  }).reverse();
  return { rows, renewals: pickupRenewals(trace, rows), summary: { ...original.summary, relatedStarts: seen.size, relatedCompletions: done.size, repeatedItems, repeatedWithoutResult } };
}
