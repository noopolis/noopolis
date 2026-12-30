import { traceStart } from "./activity-evidence.ts";
import type { ActionEvent, BehaviorTrace } from "./behavior-types.ts";

const after = (e: Pick<ActionEvent, "agent" | "seq" | "t">, x: ActionEvent) =>
  e.agent === x.agent && (e.t > x.t || (e.t === x.t && e.seq !== undefined && x.seq !== undefined && e.seq > x.seq));
const drink = (x: ActionEvent) => x.verb === "use" && x.requestedAction?.trim().toLowerCase() === "drink";

/** Follow every confirmed serving, including immediate ones and those
 * without a later decision. A short task can hide a long decision gap. */
export function afterDrinks(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const tasks = trace.tasks ?? [];
  const starts = tasks.filter(t => t.kind === "start" && t.taskId);
  const stops = new Map(tasks.filter(t => t.kind !== "start").map(t => [t.taskId, t]));
  const acts = trace.action.filter(e => e.outcomeSource === "explicit" && e.t < end);
  const drinks = acts.filter(drink), used = new Set<string>();
  const rows = [];
  for (const x of drinks) {
    if (!x.ok) continue;
    const task = starts.findLast(r => r.agent === x.agent && r.t === x.t && r.action === "drink"
      && x.seq !== undefined && r.seq < x.seq && !used.has(r.taskId));
    if (task) used.add(task.taskId);
    const stop = task && stops.get(task.taskId);
    const seq = x.seq;
    const uncertain = tasks.some(r => r.agent === x.agent && r.kind === "start" && !r.taskId && r.t <= x.t
      && (r.durationSec === undefined || x.t < r.t + r.durationSec));
    const occupied = seq !== undefined && starts.some(r => r.agent === x.agent && r !== task
      && r.seq < seq && (stops.get(r.taskId)?.seq ?? Infinity) > seq);
    const busy = occupied ? true : seq === undefined || uncertain ? null : false;
    const next = trace.sense.find(w => w.agent === x.agent && w.t > x.t && w.t < end);
    const nextAct = acts.find(e => e.ok && !["read", "wait"].includes(e.verb) && after(e, x));
    const nextTask = starts.find(e => e !== task && after(e, x) && e.t < end);
    const within = drinks.filter(e => after(e, x) && e.t - x.t <= 60);
    const repeat = within.find(e => e.ok);
    const same = x.item && within.find(e => e.ok && e.item.trim().toLowerCase() === x.item.trim().toLowerCase());
    const timing = next?.timing;
    rows.push({ agent: x.agent, clock: x.clock, earlier: x.t, place: x.place, room: x.room, item: task?.prop ?? x.item, busy,
      timed: !!task, taskId: task?.taskId ?? null, durationSec: task?.durationSec ?? null, elapsedSec: stop ? stop.t - x.t : null,
      status: stop?.kind ?? (task ? "unclosed" : "instant"), source: timing?.source ?? "unknown",
      lateSec: timing?.lateSec ?? null, delaySec: timing && timing.source !== "signal" ? timing.delaySec : null,
      observedSec: end - x.t, nextSec: next ? next.t - x.t : null, nextAfterEndSec: next && stop ? next.t - stop.t : null,
      nextVerb: nextAct?.verb ?? null, nextActSec: nextAct ? nextAct.t - x.t : null,
      nextTaskSec: nextTask ? nextTask.t - x.t : null, nextTask: nextTask?.label ?? null,
      choseWait: acts.some(e => e.t === x.t && e.agent === x.agent && e.verb === "wait" && e.ok),
      repeatSec: repeat ? repeat.t - x.t : null, sameRequestSec: same ? same.t - x.t : null,
      refusedWithinMinute: within.filter(e => !e.ok).length });
  }
  return rows;
}
