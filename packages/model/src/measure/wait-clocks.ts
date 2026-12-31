import { waitDurationSec } from "../bundles/wait-duration.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SenseEvent } from "./behavior-types.ts";

const clock = (reason?: string) => {
  const value = reason?.trim();
  return value && /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(value) ? value.padStart(5, "0") : null;
};
type Stamp = { t: number; seq?: number; agent: string };
const after = (a: Stamp, b: Stamp) => a.agent === b.agent && (a.t > b.t || a.t === b.t && (a.seq ?? 0) > (b.seq ?? 0));

// Structured observations used to add room options and the situation
// after a wait reminder. Match only this terminal block, never a mention
// inside a quote or a memory. New recordings put the reminder last.
function reminder(text: string, legacy: boolean) {
  const rows = text.split("\n");
  if (legacy && /^Now at .+\. (?:Awake and in sight within speaking range: .+\.|No one awake in sight within speaking range\. Distant contacts need a message\.)(?: (?:Voices overlap|Someone is still talking)\. You can wait to listen, interject briefly, or carry on\.)?$/u.test(rows.at(-1) ?? "")) {
    rows.pop();
    if (/^Actions here include (?:use \(thing → action\)|go →|take →) .+\.$/u.test(rows.at(-1) ?? "")) rows.pop();
  }
  return rows.at(-1);
}

function recorded(w: SenseEvent, target: string, due: number, seconds?: number) {
  if (!w.promptRecorded && !w.text) return "unknown";
  if (w.waitClock === undefined) return "unmarked";
  const tomorrow = seconds === undefined && Math.floor(due / 86400) > Math.floor(w.t / 86400);
  if (w.waitTomorrow !== undefined && w.waitTomorrow !== tomorrow) return "mismatch";
  const cue = seconds === undefined ? "Earlier you chose to wait until " + target + (w.waitTomorrow ? " tomorrow." : ".")
    : "Earlier you chose to wait for " + seconds + "s. " + (w.t >= due ? "Time is up." : (due - w.t) + "s left.");
  return w.waitClock === target && reminder(w.text, w.waitTomorrow === undefined) === cue ? "shown" : "mismatch";
}

/** A clock request can span other decisions. Measure presentation and timing independently.
 * Unmarked older prompts may include a memory, the current time or someone else's words. */
export function waitClocks(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const waits = trace.action.filter(a => a.verb === "wait" && a.ok && a.t < end);
  const named = waits.filter(a => a.reason?.trim());
  const sleeps = trace.state.filter(e => e.kind === "sleep" && e.t < end);
  const rows = [], durations = [];
  for (const w of named) {
    const seconds = waitDurationSec(w.reason);
    const target = seconds === undefined ? clock(w.reason) : "+" + seconds + "s";
    if (!target) continue;
    const minute = seconds === undefined ? Number(target.slice(0, 2)) * 60 + Number(target.slice(3)) : 0;
    const current = Math.floor(w.t / 60);
    const due = seconds !== undefined ? w.t + seconds : Math.max(w.t, (current + (minute - current % 1440 + 1440) % 1440) * 60);
    const next = named.find(a => after(a, w)), sleep = sleeps.find(a => after(a, w));
    const stop = sleep && (!next || after(next, sleep)) ? sleep : next;
    const prompts = trace.sense.filter(a => a.t < end && after(a, w) && (!stop || after(stop, a)));
    const early = prompts.filter(p => p.t < due), reached = prompts.find(p => p.t >= due);
    const cues = early.map(p => recorded(p, target, due, seconds));
    const until = reached?.t ?? stop?.t ?? end;
    const repeat = seconds === undefined ? clock(next?.reason) === target : waitDurationSec(next?.reason) === seconds;
    const status = reached ? "prompt" : stop === sleep && sleep ? "sleep"
      : next ? repeat ? "repeated" : "replaced" : due >= end ? "cutoff-before-due" : "cutoff-after-due";
    const row = {
      agent: w.agent, clock: w.clock, t: w.t, until, status, early: early.length,
      nextDay: seconds === undefined && Math.floor(due / 86400) > Math.floor(w.t / 86400),
      markedTomorrow: early.filter((p, i) => p.waitTomorrow && cues[i] === "shown").length,
      shownEarly: cues.filter(c => c === "shown").length, unmarkedEarly: cues.filter(c => c === "unmarked").length,
      unknownEarly: cues.filter(c => c === "unknown").length, conflicts: cues.filter(c => c === "mismatch").length,
      afterSec: reached ? reached.t - due : null,
      observedAfterSec: Math.max(0, until - due), atDue: reached ? recorded(reached, target, due, seconds) : null,
    };
    if (seconds === undefined) rows.push(row);
    else durations.push({ ...row, seconds, due, firstAfterSec: prompts[0] ? prompts[0].t - w.t : null,
      earlySignals: early.filter(p => p.timing?.source === "signal").length, earlyOriginsKnown: early.filter(p => p.timing).length });
  }
  return { waits: waits.length, named: named.length, rows, durations };
}
