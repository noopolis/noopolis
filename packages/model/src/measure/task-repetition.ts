import type { BehaviorTrace, TaskEvent } from "./behavior-types.ts";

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
  return { restarts, series };
}
