import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SenseEvent, TaskEvent } from "./behavior-types.ts";

const sameWork = (a: TaskEvent, b: TaskEvent) => a.place === b.place && a.room === b.room && a.label === b.label;
const key = (e: TaskEvent) => JSON.stringify([e.agent, e.taskId]);

/** Flag regular task cycles and nearby resumptions for inspection. An ongoing activity may
 * have several recorded work periods. The data cannot establish progress on an untracked object. */
export function taskRepetition(trace: BehaviorTrace) {
  const starts = new Map<string, TaskEvent>(), ends = new Map<string, TaskEvent>();
  for (const e of trace.tasks ?? []) if (e.taskId && e.kind !== "start") ends.set(key(e), e);
  const previous = new Map<string, TaskEvent>(), pending = new Map<string, TaskEvent>();
  const chains = new Map<string, TaskEvent[]>(), history: TaskEvent[][] = [];
  const restarts = [];
  for (const e of trace.tasks ?? []) {
    if (!e.taskId || !e.label || !e.place || !e.room) continue;
    const work = JSON.stringify([e.agent, e.place, e.room, e.label]);
    if (e.kind === "interrupted") {
      // A replacement start may precede its predecessor’s interruption in the same tick.
      const start = starts.get(key(e));
      if (start && sameWork(start, e)) pending.set(work, start);
    }
    if (e.kind !== "start") continue;
    starts.set(key(e), e);
    const prior = previous.get(e.agent), last = prior && ends.get(key(prior));
    if (prior && last?.kind === "completed" && last.seq < e.seq && last.t <= e.t && e.t - last.t <= 15
        && sameWork(prior, e) && prior.taskId !== e.taskId) {
      const chain = chains.get(e.agent) ?? [prior];
      if (chain.length === 1) history.push(chain);
      chain.push(e);
      chains.set(e.agent, chain);
    } else chains.delete(e.agent);
    previous.set(e.agent, e);
    const interrupted = pending.get(work);
    pending.delete(work);
    if (!interrupted || interrupted.taskId === e.taskId) continue;
    const end = ends.get(key(interrupted));
    const linked = e.resumedFrom === interrupted.taskId;
    if (end?.kind !== "interrupted" || end.seq >= e.seq || e.t < end.t || (!linked && e.t - end.t > 120)) continue;
    const spent = end.t - interrupted.t;
    if (spent < 0) continue;
    restarts.push({ linked, earlier: interrupted.t, t: e.t, agent: e.agent, place: e.place, room: e.room, label: e.label,
      clock: interrupted.clock, interruptedAt: end.clock, restartedAt: e.clock, spentSec: spent, breakSec: e.t - end.t,
      firstBudgetSec: interrupted.durationSec ?? null, nextBudgetSec: e.durationSec ?? null,
      priorRemainingSec: interrupted.durationSec ? Math.max(0, interrupted.durationSec - spent) : null });
  }
  const series = history.flatMap(chain => {
    const first = chain[0], last = chain.at(-1);
    if (chain.length < 3 || !first || !last) return [];
    const budgets = chain.map(e => e.durationSec ?? null);
    const gaps = chain.slice(1).map((e, i) => {
      const prior = chain[i], end = prior && ends.get(key(prior));
      return end ? e.t - end.t : null;
    });
    return [{ earlier: first.t, t: last.t, clock: first.clock, lastClock: last.clock, agent: first.agent, place: first.place,
      room: first.room, label: first.label, starts: chain.length, budgets, gaps, sameBudget: budgets.includes(null) ? null : new Set(budgets).size === 1,
      startIntervals: chain.slice(1).map((e, i) => e.t - (chain[i]?.t ?? e.t)) }];
  });
  return { restarts, series, routines: recentRoutines(trace), fridge: fridgeChecks(trace) };
}

const routine = /^(?:brush teeth|take shower|wash face|wash hands|eat)\b/u;

// Match the feedback actually printed in this decision. A remark, an
// untimed memory or last night's completion is not the current reminder.
function completionCue(wake: SenseEvent | undefined, done: TaskEvent, activity: string) {
  if (!wake?.promptRecorded) return null;
  const text = wake.text.replace(/“[^”\n]*”/gu, "");
  if (text.includes("Finished: " + activity + " at the ")) return "notice";
  const when = done.clock.slice(0, 5);
  const what = activity === "eat" ? "eating" : activity;
  const marker = when + " you finished " + what;
  return text.split("Recent actions and words. ").slice(1).some(line =>
    line.split("\n")[0]?.includes(marker)) ? "reminder" : false;
}

/** A review window, not a minimum healthy interval. Keep every opportunity,
 * including those cut short by the end of a recording. Use the actor and
 * action across all rooms. A fresh start need not mean a second completion. */
export function recentRoutines(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const tasks = trace.tasks ?? [];
  const starts = new Map<string, TaskEvent>(), rows = [];
  for (const e of tasks) {
    const activity = e.label.match(routine)?.[0];
    if (!activity || !e.taskId) continue;
    if (e.kind === "start") { starts.set(key(e), e); continue; }
    const start = starts.get(key(e));
    starts.delete(key(e));
    if (!start || !sameWork(start, e) || e.kind !== "completed" || e.t <= start.t || start.seq >= e.seq) continue;
    const observed = Math.max(0, Math.min(1200, end - e.t));
    const next = tasks.find(t => t.agent === e.agent && t.kind === "start" && t.taskId && t.taskId !== e.taskId && !t.resumedFrom
      && t.seq > e.seq && t.t >= e.t && t.t < end && t.t - e.t <= 1200 && t.label.match(routine)?.[0] === activity);
    const terminal = next && tasks.find(t => t.agent === e.agent && t.taskId === next.taskId && t.kind !== "start"
      && t.seq > next.seq && sameWork(next, t));
    const intervening = next && tasks.filter(t => t.agent === e.agent && t.kind === "start" && t.seq > e.seq && t.seq < next.seq);
    const consumed = next && trace.action.some(a => a.agent === e.agent && a.verb === "use" && a.outcomeSource && a.ok
      && /^(?:drink|eat)\b/iu.test(a.requestedAction ?? "") && a.seq !== undefined && a.seq > e.seq && a.seq < next.seq);
    const prompts = trace.sense.filter(w => w.agent === e.agent && w.t >= e.t && w.t < end && w.t - e.t <= 1200
      && (w.t > e.t || (w.seq ?? 0) > e.seq) && (!next || w.t < next.t || (w.t === next.t && (w.seq ?? Infinity) < next.seq)));
    const cues = prompts.map(w => completionCue(w, e, activity));
    const atStart = next && prompts.at(-1)?.t === next.t ? cues.at(-1) : null;
    rows.push({ agent: e.agent, activity, clock: e.clock, t: e.t, durationSec: e.t - start.t, observedSec: observed, completeWindow: e.t + 1200 < end,
      prompts: { count: prompts.length, recorded: cues.filter(c => c !== null).length,
        notices: cues.filter(c => c === "notice").length, reminders: cues.filter(c => c === "reminder").length },
      next: next ? { earlier: e.t, t: next.t, clock: next.clock, afterSec: next.t - e.t, status: terminal?.kind ?? "unknown",
        otherStarts: intervening?.map(x => x.label) ?? [], foodOrDrink: !!consumed || !!intervening?.some(t => /^(eat|drink)\b/u.test(t.label)),
        completionInPrompt: atStart == null ? null : !!atStart } : null });
  }
  return rows;
}

// Compare only the displayed portion counts. Packages can change and a
// resident might be looking for something the display doesn't describe.
function displayedPortions(wake: SenseEvent) {
  if (!wake.promptRecorded) return null;
  const cleaned = wake.text.replace(/“[^”\n]*”/gu, "");
  const rows = Array.from(cleaned.matchAll(/(?:^|\. |^New: )In the kitchen \(available portions\): ((?:[a-z ]+ \d+, )*prepared \d+)\.(?=\s|$)/gmu));
  const done = Array.from(cleaned.matchAll(/(?:^|\. |^New: )Finished: check fridge at the fridge\.(?=\s|$)/gmu));
  // The compact and full views can place other status lines between them.
  return rows.length === 1 && done.length === 1 && rows[0] && done[0] && rows[0].index < done[0].index ? rows[0][1] ?? null : null;
}

/** Link consecutive completed checks by one person at one fridge.
 * Anchor the notice to their first subsequent decision. Preserve a
 * changed result and a missing notice as different outcomes. */
export function fridgeChecks(trace: BehaviorTrace) {
  const tasks = trace.tasks ?? [];
  const finishes = tasks.filter(t => t.action === "check fridge" && t.prop === "fridge" && t.kind === "completed");
  const checks = finishes.map(done => {
    const same = tasks.filter(t => done.taskId && t.taskId === done.taskId);
    const start = same[0];
    const verified = same.length === 2 && same[1] === done && start?.kind === "start" &&
      start.agent === done.agent && !!done.place && sameWork(start, done) && start.seq < done.seq && start.t < done.t;
    const wake = trace.sense.find(w => w.agent === done.agent && w.seq !== undefined && w.seq > done.seq && w.t >= done.t);
    const superseded = wake?.seq !== undefined && finishes.some(f => f.agent === done.agent &&
      f.seq > done.seq && f.seq < (wake.seq ?? 0));
    const shown = verified && wake && !superseded ? displayedPortions(wake) : null;
    return { done, start: verified ? start : null, wake, shown };
  });
  const previous = new Map<string, typeof checks[number]>();
  const rows = [];
  for (const check of checks) {
    const { done, start, shown } = check;
    const prior = previous.get(done.agent);
    previous.set(done.agent, check);
    if (!start || !prior?.start || !sameWork(prior.done, done) || prior.done.seq >= start.seq ||
      prior.done.t > start.t || done.t - prior.done.t > 180) continue;
    const received = prior.wake?.seq !== undefined && prior.wake.seq < start.seq && prior.wake.t <= start.t && prior.shown !== null;
    const result = !received || shown === null ? "unknown" : shown === prior.shown ? "same" : "changed";
    const otherTask = tasks.some(t => t.agent === done.agent && t.seq > prior.done.seq && t.seq < start.seq && t.kind === "start");
    rows.push({ agent: done.agent, place: done.place, earlier: prior.done.t, t: done.t, clock: done.clock, prior: prior.done.clock,
      gapSec: start.t - prior.done.t, otherTask, received, result });
  }
  return { rows, summary: { completed: finishes.length, shown: checks.filter(c => c.shown !== null).length,
    repeated: rows.length, same: rows.filter(r => r.result === "same").length,
    immediateSame: rows.filter(r => r.result === "same" && r.gapSec === 0).length,
    changed: rows.filter(r => r.result === "changed").length, unknown: rows.filter(r => r.result === "unknown").length } };
}
