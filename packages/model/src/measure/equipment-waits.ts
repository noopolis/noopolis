import { EXCLUSIVE_HOME_PROPS } from "../bundles/home-equipment.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SenseEvent, TaskEvent } from "./behavior-types.ts";

type Stamp = { t: number; seq?: number };
const before = (a: Stamp, b: Stamp) => a.t < b.t ||
  (a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq);
const words = (s: string) => s.toLowerCase().trim().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const position = (a: { place: string; room: string }, b: { place: string; room: string }) =>
  !!a.room && !!a.place && a.place === b.place && a.room === b.room;

/** Track waits for a named object after the simulation showed who was using it.
 * Keep redisplay, a new user, an intervening decision and no later observation
 * separate. A phrase in a prompt could also be a quote. It is a review cue. */
export function equipmentWaits(trace: BehaviorTrace) {
  const tasks = trace.tasks ?? [], end = traceStart(trace) + trace.durationSec;
  const starts = tasks.filter(s => s.kind === "start" && !!s.taskId && s.prop && EXCLUSIVE_HOME_PROPS.has(s.prop));
  const finishes = tasks.filter(s => s.kind !== "start");
  const appeared = (s: TaskEvent, w: SenseEvent) => !!w.promptRecorded && !!w.visibleTasks?.includes(s.taskId)
    && w.agent !== s.agent && position(w, s) && before(s, w) && w.text.includes(" is using the " + s.prop + " to " + s.action + ".")
    && !finishes.some(e => e.taskId === s.taskId && before(e, w));
  const rows = [];
  let named = 0;
  for (const a of trace.action) {
    if (a.verb !== "wait" || !a.ok || !a.reason || a.t >= end) continue;
    const prop = words(a.reason);
    if (!EXCLUSIVE_HOME_PROPS.has(prop)) continue;
    named++;
    const seen = trace.sense.findLast(w => w.agent === a.agent && before(w, a));
    if (!seen || !position(seen, a)) continue;
    const possible = starts.filter(s => s.prop === prop && appeared(s, seen));
    const task = possible[0];
    if (!task || possible.length !== 1 || starts.some(s => s !== task && s.taskId === task.taskId)) continue;
    const ends = finishes.filter(e => e.taskId === task.taskId && e.t < end);
    const release = ends[0];
    if (ends.length > 1 || release && (release.agent !== task.agent || !before(a, release))) continue;
    const next = trace.sense.find(w => w.agent === a.agent && before(a, w) && w.t < end);
    const stop = trace.state.find(s => s.agent === a.agent && before(a, s) && s.t < end &&
      (s.kind === "sleep" || s.kind === "go" || s.kind === "arrive" || (s.kind === "spot" && !position(a, s))));
    const replacement = trace.action.find(r => r.agent === a.agent && before(a, r) && r.t < end && r.ok && r.verb === "wait");
    const first = stop && (!replacement || before(stop, replacement)) ? stop : replacement;
    const earlierStop = first && (!next || before(first, next)) ? first : undefined;
    const released = release && (!next || before(release, next));
    const status = earlierStop ? "left-or-replaced" : !next ? released ? "cutoff-after" : "cutoff-before"
      : !position(seen, next) ? "elsewhere" : released ? "after-release" : "intervening";
    const observed = next && status === "after-release" && next.promptRecorded;
    const inUse = observed && next.visibleTasks ? starts.some(s => s.prop === prop && s.taskId !== task.taskId && appeared(s, next)) : null;
    rows.push({ agent: a.agent, earlier: a.t, clock: a.clock, prop, taskId: task.taskId, other: task.agent, status,
      t: earlierStop?.t ?? next?.t ?? Math.max(a.t, end - (trace.simSecondsPerTick ?? 1)),
      released: release?.clock ?? null, outcome: release?.kind ?? null, nextPrompt: next?.clock ?? null,
      afterSec: next && release && status === "after-release" ? next.t - release.t : null,
      inUse, saysFree: observed ? next.text.includes("The " + prop + " is free.") : null,
      saysStopped: observed ? next.text.includes(" stopped using the " + prop + ".") : null });
  }
  return { named, rows };
}
