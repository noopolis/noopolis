import { traceStart, type activityEvidence } from "./activity-evidence.ts";
import type { BehaviorTrace, TaskEvent } from "./behavior-types.ts";

const key = (e: TaskEvent) => JSON.stringify([e.place, e.prop]);
const operation = (e: TaskEvent) => (e.prop === "window" || e.prop === "cello case") && (e.action === "open" || e.action === "close");

/** Only explicit changes to a shared fixture. No inference from speech,
 * the initial decor, looking outside or playing an instrument. Legacy
 * recordings may have represented an adjustment or a different object. */
export function fixtureChanges(trace: BehaviorTrace, work: ReturnType<typeof activityEvidence>) {
  const tasks = trace.tasks ?? [], from = traceStart(trace), until = from + trace.durationSec;
  const records = new Map(work.records.map(r => [r.taskId, r]));
  const invalid = new Set(work.errors.map(e => e.taskId));
  const operating = new Map<string, { id: string; until: number }>();
  const starts = tasks.filter(e => e.kind === "start" && operation(e));
  for (const task of starts) {
    const id = key(task), r = records.get(task.taskId);
    if (!r || !task.taskId || !task.place || !task.agent || !task.durationSec || task.durationSec < 0 ||
      task.t < from || task.t >= until || (r.status !== "completed" && r.status !== "interrupted")) invalid.add(task.taskId);
    if (!r || r.expectedSec <= 0) continue;
    const other = operating.get(id);
    if (other && task.t < other.until) {
      invalid.add(task.taskId);
      invalid.add(other.id);
    }
    if (!other || task.t + r.expectedSec > other.until) operating.set(id, { id: task.taskId, until: task.t + r.expectedSec });
  }

  const summary = { starts: starts.length, completed: 0, interrupted: 0, unknown: 0, comparable: 0, repeated: 0, differentActor: 0 };
  const repeated = [];
  const state = new Map<string, TaskEvent>();
  const begun = new Map(starts.map(t => [t.taskId, t]));
  const forget = (event: TaskEvent) => {
    if (event.place) state.delete(key(event));
    else state.clear();
  };
  for (const e of tasks) {
    if (e.kind === "start") {
      if (operation(e) && invalid.has(e.taskId)) {
        summary.unknown++;
        forget(e);
      }
      continue;
    }
    const task = begun.get(e.taskId);
    if (!task || invalid.has(e.taskId)) {
      if (task) forget(task);
      if (operation(e)) forget(e);
      continue;
    }
    if (e.kind === "interrupted") { summary.interrupted++; continue; }
    const id = key(task), previous = state.get(id);
    summary.completed++;
    if (previous && previous.t <= task.t && previous.seq < task.seq) {
      summary.comparable++;
      if (previous.action === task.action) {
        summary.repeated++;
        if (previous.agent !== task.agent) summary.differentActor++;
        repeated.push({ earlier: previous.t, t: task.t, first: previous.agent, agent: task.agent, place: task.place,
          prop: task.prop, action: task.action, clock: task.clock, completed: e.t });
      }
    }
    state.set(id, { ...task, t: e.t, seq: e.seq });
  }
  return { summary, repeated };
}
