import { type activityEvidence, traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SpeechEvent, TaskEvent } from "./behavior-types.ts";

const following = /\bafter (?:breakfast|lunch|dinner|we eat|you eat|i eat|we finish eating|you finish eating|i finish eating)\b/iu;
const priority = /\b(?:finish (?:eating|(?:your |my |our )?(?:breakfast|lunch|dinner))|eat|breakfast|lunch|dinner) first\b/iu;
type At = { t: number; seq?: number };
const later = (a: At, b: At) => a.t > b.t || (a.t === b.t && (a.seq ?? 0) > (b.seq ?? Infinity));
type Evidence = ReturnType<typeof activityEvidence>;
type Address = { agent: string; to: string; line: string; status: string; content: string | null; heard: string | null };

/** “After breakfast” need not be a promise. Locate the first subsequent
 * meal ending for each named participant. The next decision, words and
 * work are separate opportunities for a reader to look for a return.
 * Only the reader can judge what the remark referred to. */
export function afterMeals(trace: BehaviorTrace, tasks: Evidence, directed: readonly Address[]) {
  const end = traceStart(trace) + trace.durationSec;
  const bad = new Set(tasks.errors.map(e => e.taskId));
  const records = new Map(tasks.records.map(r => [r.taskId, r]));
  const terminal = new Map((trace.tasks ?? []).filter(t => t.kind !== "start").map(t => [t.taskId, t]));
  const starts = (trace.tasks ?? []).filter(t => t.kind === "start" && t.t < end && (t.action === "eat" || /^eat\b/u.test(t.label)));

  function findMeal(line: SpeechEvent, agent: string) {
    let status = "no-observed-meal", interruptions = 0;
    let stop: TaskEvent | undefined;
    for (const meal of starts) {
      if (meal.agent !== agent) continue;
      const last = terminal.get(meal.taskId), record = records.get(meal.taskId);
      if (last && !later(last, line) && last.agent === agent && !bad.has(meal.taskId)) continue;
      if (!meal.taskId || bad.has(meal.taskId) || !record || (last && !later(last, meal))) {
        status = "unverified";
        continue;
      }
      if (!last || last.t >= end) {
        status = record.status === "censored" || last && last.t >= end ? "cutoff" : "unverified";
        continue;
      }
      if (last.kind === "interrupted") {
        status = "interrupted";
        interruptions++;
        continue;
      }
      status = "completed";
      stop = last;
      break;
    }
    const follows = (e: At & { agent: string }) => !!stop && e.agent === agent && later(e, stop) && e.t < end;
    const prompt = trace.sense.find(follows);
    const spoken = trace.speech.find(s => s.kind === "say" && follows(s));
    const work = trace.tasks?.find(s => s.kind === "start" && follows(s));
    return { agent, status, interruptions, earlier: line.t, t: stop?.t ?? Math.max(line.t, end - 1),
      finished: stop?.clock ?? null, observedSec: stop ? end - stop.t : null,
      prompt: prompt?.clock ?? null, spoken: spoken?.clock ?? null, to: spoken?.to || null,
      work: work ? { at: work.clock, label: work.label } : null };
  }

  const rows = [];
  for (const line of trace.speech) {
    if (line.kind !== "say" || line.t >= end) continue;
    const match = following.exec(line.text) ?? priority.exec(line.text);
    if (!match) continue;
    const to = line.to && line.to !== line.agent ? line.to : null;
    const d = to && line.line ? directed.find(r => r.agent === line.agent && r.to === to && r.line === line.line) : null;
    rows.push({ agent: line.agent, to, clock: line.clock, t: line.t, phrase: match[0],
      delivery: d?.status ?? null, heard: d?.heard ?? null, content: d?.content ?? null,
      participants: [findMeal(line, line.agent), ...(to ? [findMeal(line, to)] : [])] });
  }
  return rows;
}
