import { traceStart, type activityEvidence } from "./activity-evidence.ts";
import type { BehaviorTrace, TaskEvent } from "./behavior-types.ts";

const flexible = new Set(["read", "watch", "write", "draw", "sketch", "practice", "play", "use laptop", "sew mask", "hem"]);
const sameSetup = (a: TaskEvent, b: TaskEvent) => a.place === b.place && a.room === b.room && a.zone === b.zone &&
  a.label === b.label && a.toolId === b.toolId && a.materialId === b.materialId;

/** A completion may be a decision boundary within the same observable
 * activity. Join only touching periods with matching equipment, after an
 * actual completion, in the original log order. Keep the decisions too. */
export function workSessions(trace: BehaviorTrace, activity: ReturnType<typeof activityEvidence>) {
  const invalid = new Set(activity.errors.map(e => e.taskId));
  const statuses = new Map(activity.records.map(e => [e.taskId, e.status]));
  const ends = new Map(trace.tasks?.filter(t => t.kind !== "start").map(e => [e.taskId, e]));
  const until = traceStart(trace) + trace.durationSec;
  type Session = { earlier: number; t: number; agent: string; label: string; place: string; room: string; clock: string;
    windowSec: number; periods: string[]; declared: (number | null)[]; source: string[]; status: string; observedSec: number };
  const periods: ReturnType<typeof workAttention>[] = [];
  const sessions: Session[] = [], previous = new Map<string, { task: TaskEvent; row: Session }>();
  let starts = 0, excluded = 0;
  for (const task of trace.tasks ?? []) {
    if (task.kind !== "start") continue;
    const { agent, taskId, label, place, room, t, clock } = task;
    const last = previous.get(agent);
    previous.delete(agent);
    if (!flexible.has(task.action ?? "")) continue;
    starts++;
    const status = statuses.get(taskId), end = ends.get(taskId);
    if (!taskId || !place || !room || !status || invalid.has(taskId)
      || !["completed", "interrupted", "censored"].includes(status) || (!end && status !== "censored")) {
      excluded++;
      continue;
    }
    const from = last && ends.get(last.task.taskId);
    const joins = last && from?.kind === "completed" && from.t === t && from.seq < task.seq && !task.resumedFrom
      && sameSetup(last.task, task) && !trace.state.some(e => e.agent === agent && e.t === t &&
        ["go", "arrive", "spot", "sleep"].includes(e.kind) && (e.seq === undefined || (e.seq > from.seq && e.seq < task.seq)));
    const row: Session = joins ? last.row : {
      earlier: t, t, agent, label, place, room, clock, windowSec: Math.max(0, until - t), periods: [], declared: [], source: [], status, observedSec: 0,
    };
    if (!joins) sessions.push(row);
    row.periods.push(taskId);
    row.declared.push(task.durationSec ?? null);
    row.source.push(task.timing ?? "unspecified");
    row.status = status;
    row.t = end?.t ?? until;
    row.observedSec = Math.max(0, row.t - row.earlier);
    periods.push(workAttention(trace, task, row.t));
    previous.set(agent, { task, row });
  }
  const followup = [...new Set(sessions.map(r => r.label))].map(label => ({
    label, windows: sessionWindows(sessions.filter(r => r.label === label)),
  }));
  const attention = { periods,
    prompted: periods.filter(r => r.wakes.length > 0).length,
    routine: periods.filter(r => r.wakes.some(w => w.source === "routine")).length,
    missingSource: periods.filter(r => r.wakes.some(w => w.source === "unknown")).length,
  };
  return { starts, excluded, joined: starts - excluded - sessions.length, sessions, followup, attention };
}

/** Eligibility is fixed by the clock at onset. Never exclude only
 * unfinished sessions or give an early stop more observation time. */
export function sessionWindows(rows: readonly { observedSec: number; windowSec: number }[]) {
  return [180, 600, 900].map(seconds => {
    const eligible = rows.filter(r => r.windowSec > seconds);
    return { seconds, eligible: eligible.length, tooLate: rows.length - eligible.length,
      endedAt: eligible.filter(r => r.observedSec === seconds).length,
      continued: eligible.filter(r => r.observedSec > seconds).length };
  });
}

/** A wake is an opportunity, not evidence of what a person thought or
 * an obligation to speak. Exclude both boundary ticks, including renewals.
 * A signal is kept separate from a person's own routine and chosen waits. */
function workAttention(trace: BehaviorTrace, task: TaskEvent, end: number) {
  const { t: earlier, agent, taskId, label, clock } = task;
  const same = trace.sense.filter(w => w.agent === agent && w.t >= earlier && w.t < end);
  const wakes = same.filter(w => w.t > earlier).map(w => ({
    t: w.t, clock: w.clock, source: w.timing?.source ?? "unknown", lateSec: w.timing?.lateSec ?? null,
  }));
  let last = earlier, longestSec = 0;
  for (const w of wakes) {
    longestSec = Math.max(longestSec, w.t - last);
    last = w.t;
  }
  return { agent, taskId, label, clock, earlier, t: end, observedSec: end - earlier, timing: task.timing ?? "unspecified",
    recordedAtStart: same.some(w => w.t === earlier && w.seq !== undefined && w.seq < task.seq),
    longestSec: Math.max(longestSec, end - last), wakes };
}
