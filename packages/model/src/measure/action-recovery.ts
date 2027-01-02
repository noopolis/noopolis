import { traceStart } from "./activity-evidence.ts";
import type { ActionEvent, BehaviorTrace } from "./behavior-types.ts";

const physical = new Set(["use", "take", "hand", "leave", "go"]);
type At = { t: number; seq?: number };
const after = (a: At, b: At) => a.t > b.t || (a.t === b.t && (a.seq ?? 0) > (b.seq ?? 0));

const label = (s: string) => s.toLowerCase().trim().replace(/^(?:the |a )?(?:cup of )?/u, "");

/** A blocked handoff can still be followed by the recipient getting a matching item.
 * This is evidence of an outcome, never proof of the intended object or a causal link.
 */
function recipientOutcome(trace: BehaviorTrace, a: ActionEvent, end: number) {
  if (a.verb !== "hand" || !a.to || !a.item || !a.place) return null;
  const id = a.to.replace(/^@/, "");
  if (!trace.sense.some(w => w.agent === id) && !trace.body?.spans.some(s => s.agent === id)) return null;
  const nearby = (event: At & { place: string; agent: string; item: string }) =>
    event.agent === id && event.place === a.place && after(event, a) && event.t <= a.t + 90
    && label(a.item) === label(event.item);
  const take = trace.transfers?.find(e => e.kind === "take" && nearby(e));
  const use = trace.action.find(e => e.verb === "use" && e.ok && e.outcomeSource === "explicit" && nearby(e)
    && /^(?:drink|eat|consume)$/iu.test(e.requestedAction ?? ""));
  const outcome = take && (!use || after(use, take)) ? take : use;
  return { recipient: id, afterSec: outcome ? outcome.t - a.t : null,
    kind: !outcome ? end - a.t < 90 ? "censored" : "unobserved" : "from" in outcome
      ? outcome.from === a.agent ? "direct" : "other-receipt" : "consumed" };
}

/** Measure access to the next decision after a physical refusal, even in a turn with successful speech.
 * A new prompt does not mean the agent solved the problem. A wait or change of plan can be appropriate.
 */
export function actionRecovery(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const rows = trace.action.filter(a => !a.ok && physical.has(a.verb)).map(a => {
    const next = trace.sense.find(w => w.agent === a.agent && after(w, a));
    const decision = trace.mind.find(d => d.kind === "decision" && d.agent === a.agent && after(d, a)
      && (!next || after(next, d)));
    const prior = trace.sense.findLast(w => w.agent === a.agent && after(a, w));
    const later = trace.action.filter(v => v.agent === a.agent && after(v, a) && decision && after(decision, v));
    const changed = later.some(v => v.ok && physical.has(v.verb));
    const waited = later.some(v => v.ok && v.verb === "wait");
    const during = trace.tasks?.findLast(t => t.agent === a.agent && after(a, t));
    const elapsed = (next?.t ?? end) - a.t;
    const status = !prior || !decision || a.outcomeSource !== "explicit" ? "unverified"
      : changed ? "physical-action" : waited ? "wait" : during?.kind === "start" ? "in-task"
      : next ? "prompted" : "censored";
    return { recipientOutcome: recipientOutcome(trace, a, end), agent: a.agent, clock: a.clock, verb: a.verb, item: a.item, status, observedSec: elapsed,
      nextPromptSec: next ? elapsed : null, nextClock: next?.clock ?? null };
  });
  // A review threshold, not a physical limit. Do not impute a next prompt at the end of a run.
  const eligible = rows.filter(r => r.status === "prompted" || r.status === "censored");
  const thresholdSec = Math.max(30, trace.simSecondsPerTick ?? 0);
  const evaluable = eligible.filter(r => r.status === "prompted" || r.observedSec > thresholdSec);
  return { rows, eligible: eligible.length, censored: eligible.filter(r => r.status === "censored").length,
    thresholdSec, evaluable: evaluable.length, unknownAtThreshold: eligible.length - evaluable.length,
    delayed: evaluable.filter(r => r.observedSec > thresholdSec) };
}
