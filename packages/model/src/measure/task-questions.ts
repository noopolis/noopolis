import type { BehaviorTrace, TaskEvent } from "./behavior-types.ts";

// An unqualified present progressive may also refer to a project or a future plan.
// Keep the evidence for a reader. Never treat a tense as a state assertion.
const mentions: Record<string, string> = {
  drawing: "draw", reading: "read", eating: "eat", cooking: "cook", writing: "write list",
  unpacking: "unpack", showering: "take shower", sewing: "sew",
};
const question = /\bare you (?:still |busy )?([a-z]+)\b([^?!.]*)\?/iu;
const otherTime = /\b(?:later|tomorrow|tonight|next|yesterday|going to|this (?:evening|weekend)|if|when|after|before)\b/iu;
const before = (x: { t: number; seq?: number }, y: { t: number; seq?: number }) =>
  x.t < y.t || (x.t === y.t && (x.seq ?? 0) < (y.seq ?? 0));

export function taskQuestions(trace: BehaviorTrace) {
  const rows = [];
  for (const line of trace.speech) {
    if (line.kind !== "say" || !line.to || line.to === line.agent) continue;
    const m = question.exec(line.text);
    if (!m?.[1] || otherTime.test(m[2] ?? "")) continue;
    const verb = m[1].toLowerCase();
    const activity = Object.hasOwn(mentions, verb) && mentions[verb];
    if (!activity) continue;
    const active = new Map<string, TaskEvent>();
    const matches = (e: TaskEvent) => e.label === activity || e.label.startsWith(activity + " ");
    let last: TaskEvent | undefined;
    for (const task of trace.tasks ?? []) {
      if (task.agent !== line.to || !task.taskId || !before(task, line)) continue;
      if (task.kind === "start") active.set(task.taskId, task);
      else {
        const start = active.get(task.taskId);
        if (start && start.place === task.place && start.label === task.label && matches(task)) last = task;
        active.delete(task.taskId);
      }
    }
    // Use the actual questioner's prompt on the same decision tick. A nearby
    // person or a much earlier prompt does not establish a visual cue.
    const cue = trace.sense.findLast(p => p.agent === line.agent && p.t === line.t && before(p, line));
    const shown = cue?.promptRecorded ? cue.visibleTasks : undefined;
    const current = [...active.values()];
    const match = current.find(matches);
    const evidence = match ?? last;
    rows.push({ agent: line.agent, to: line.to, clock: line.clock, t: line.t, earlier: evidence?.t ?? line.t,
      activity, status: match ? "active" : last?.kind ?? "unknown", sinceEndSec: last && !match ? line.t - last.t : null,
      current: current.map(e => ({ label: e.label, shown: shown?.includes(e.taskId) ?? null })) });
  }
  return rows;
}
