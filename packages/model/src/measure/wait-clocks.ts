import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SenseEvent } from "./behavior-types.ts";

const clock = (reason?: string) => {
  const value = reason?.trim();
  return value && /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(value) ? value.padStart(5, "0") : null;
};
type Stamp = { t: number; seq?: number; agent: string };
const after = (a: Stamp, b: Stamp) => a.agent === b.agent && (a.t > b.t || a.t === b.t && (a.seq ?? 0) > (b.seq ?? 0));

function recorded(w: SenseEvent, target: string) {
  if (!w.promptRecorded && !w.text) return "unknown";
  if (w.waitClock === undefined) return "unmarked";
  const cue = "Earlier you chose to wait until " + target + ".";
  return w.waitClock === target && w.text.split("\n").at(-1) === cue ? "shown" : "mismatch";
}

/** A clock request can span other decisions. Measure presentation and timing independently.
 * Unmarked older prompts may include a memory, the current time or someone else's words. */
export function waitClocks(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const waits = trace.action.filter(a => a.verb === "wait" && a.ok && a.t < end);
  const named = waits.filter(a => a.reason?.trim());
  const sleeps = trace.state.filter(e => e.kind === "sleep" && e.t < end);
  const rows = [];
  for (const w of named) {
    const target = clock(w.reason);
    if (!target) continue;
    const minute = Number(target.slice(0, 2)) * 60 + Number(target.slice(3));
    const current = Math.floor(w.t / 60);
    const due = Math.max(w.t, (current + (minute - current % 1440 + 1440) % 1440) * 60);
    const next = named.find(a => after(a, w)), sleep = sleeps.find(a => after(a, w));
    const stop = sleep && (!next || after(next, sleep)) ? sleep : next;
    const prompts = trace.sense.filter(a => a.t < end && after(a, w) && (!stop || after(stop, a)));
    const early = prompts.filter(p => p.t < due), reached = prompts.find(p => p.t >= due);
    const cues = early.map(p => recorded(p, target));
    const until = reached?.t ?? stop?.t ?? end;
    const status = reached ? "prompt" : stop === sleep && sleep ? "sleep"
      : next ? clock(next.reason) === target ? "repeated" : "replaced" : due >= end ? "cutoff-before-due" : "cutoff-after-due";
    rows.push({
      agent: w.agent, clock: w.clock, t: w.t, until, status, early: early.length,
      shownEarly: cues.filter(c => c === "shown").length, unmarkedEarly: cues.filter(c => c === "unmarked").length,
      unknownEarly: cues.filter(c => c === "unknown").length, conflicts: cues.filter(c => c === "mismatch").length,
      afterSec: reached ? reached.t - due : null,
      observedAfterSec: Math.max(0, until - due), atDue: reached ? recorded(reached, target) : null,
    });
  }
  return { waits: waits.length, named: named.length, rows };
}
