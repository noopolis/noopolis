import type { BehaviorTrace, BodySpan, StateEvent } from "./behavior-types.ts";
import { showsActivity } from "./body-intervals.ts";
import { traceStart } from "./activity-evidence.ts";
import type { handoffContext } from "./handoff-context.ts";

const position = (span?: BodySpan) => span ? { place: span.place, room: span.room, area: span.zone ?? span.room } : null;

/** A spot event writes the destination immediately. Its timer is evidence
 * of a planned crossing, not measured movement or proof of arrival. */
export function indoorApproaches(trace: BehaviorTrace) {
  const start = traceStart(trace), cutoff = start + trace.durationSec, step = trace.simSecondsPerTick;
  const spans = new Map<string, BodySpan[]>();
  for (const b of trace.body?.spans ?? []) {
    const rows = spans.get(b.agent) ?? [];
    rows.push(b);
    spans.set(b.agent, rows);
  }
  const paths = new Map<string, StateEvent[]>();
  for (const x of trace.state) {
    if (!["spot", "arrive", "go", "sleep", "wake-up"].includes(x.kind)) continue;
    const rows = paths.get(x.agent) ?? [];
    rows.push(x);
    paths.set(x.agent, rows);
  }
  const legs = [];
  for (const [agent, moves] of paths) {
    const bodies = spans.get(agent) ?? [];
    for (const [i, x] of moves.entries()) {
      if (x.kind !== "spot" || x.initial || !x.travelSec || x.travelSec <= 0 || x.t < start || x.t >= cutoff) continue;
      const due = x.t + x.travelSec, next = moves[i + 1];
      const until = Math.min(due, next?.t ?? Infinity, cutoff);
      const before = step && bodies.find(b => start + b.begin * step < x.t && x.t <= start + b.end * step);
      const after = step && due < cutoff && until === due && bodies.find(b =>
        start + b.begin * step <= due && due < start + b.end * step);
      // Only apportion otherwise unoccupied, visible seconds. Count no
      // time through a gap, a different destination or unrelated work.
      const windows = step ? bodies.flatMap(b => {
        const t = Math.max(x.t, start + b.begin * step), end = Math.min(until, start + b.end * step);
        if (t >= end || b.sleeping || showsActivity(b) || !x.place || b.place !== x.place || !x.room || b.room !== x.room
          || b.zone && x.spot && b.zone !== x.spot) return [];
        return [{ agent, t, until: end }];
      }) : [];
      legs.push({ agent, t: x.t, seq: x.seq, clock: x.clock, place: x.place, room: x.room, spot: x.spot, due, until,
        before: before ? position(before) : null, atDue: after ? position(after) : null, windows });
    }
  }
  return legs.sort((a, b) => a.t - b.t);
}

export type Approach = ReturnType<typeof indoorApproaches>[number];

// Offering to someone who is still approaching differs from the moving
// person successfully taking the object before the timer runs out.
export function offersDuringApproach(legs: Approach[], context: ReturnType<typeof handoffContext>) {
  return context.offers.flatMap(o => {
    const leg = legs.find(l => l.agent === o.to && l.place === o.place && l.t <= o.t && o.t < l.until
      && (l.t < o.t || l.seq !== undefined && l.seq < o.seq));
    if (!leg) return [];
    return [{ agent: o.agent, to: o.to, item: o.item, t: o.t, clock: o.clock, earlier: leg.t, place: leg.place,
      spot: leg.spot, remainingSec: leg.due - o.t, frame: leg.windows.some(w => w.t <= o.t && o.t < w.until),
      pickup: o.pickup, pickupRelativeSec: o.pickup ? o.pickup.t - leg.due : null }];
  });
}

type Timed = { agent: string; t: number; seq?: number | undefined };
const earlier = (a: Timed, b: Timed) => a.t < b.t ||
  (a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq);

/** Follow everyone who started crossing a room. The timer is a lower
 * bound for reaching. A conversational prompt on approach need not give a
 * person any chance to do the thing they walked over for. The 30s window
 * is a review aid. It is not a deadline for moving or speaking. */
export function arrivalDecisions(legs: Approach[], trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  return legs.map(leg => {
    const { agent, t, place, clock, spot, seq, due } = leg;
    const after = (e: Timed) => e.agent === agent && e.t < end && earlier(leg, e);
    const stop = trace.tasks?.find(e => e.t === t && seq !== undefined && e.seq > seq && e.agent === agent
      && e.kind === "interrupted" && e.reason === "moved or went to sleep");
    const horizon = due + 30;
    const until = Math.min(end, horizon);
    const first = trace.sense.find(e => after(e) && e.t >= due && e.t <= horizon);
    const prior = (e: Timed) => after(e) && e.t <= horizon && (!first || earlier(e, first));
    const choices = [
      ...trace.state.filter(e => ["spot", "arrive", "go", "sleep"].includes(e.kind) && prior(e)).map(e => ({ ...e, type: "change" })),
      ...(trace.tasks ?? []).filter(e => e.kind === "start" && prior(e)).map(e => ({ ...e, type: "activity" })),
      ...trace.action.filter(e => e.ok && e.verb === "wait" && (e.reason || e.t >= due) && prior(e)).map(e => ({ ...e, type: "wait" })),
    ].sort((a, b) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0));
    const choice = choices[0];
    const fullWindow = end > horizon;
    const recorded = trace.sense.some(w => w.agent === agent && earlier(w, leg));
    const outcome = choice?.type ?? (first ? "prompt" : !fullWindow ? "cut short" : recorded ? "no prompt" : "unknown");
    return { agent, earlier: t, place, clock, spot, due, interrupted: stop?.label ?? null, fullWindow, recorded, outcome,
      t: choice?.t ?? first?.t ?? until, afterSec: first && !choice ? first.t - due : null,
      source: first && !choice ? first.timing?.source ?? "unknown" : null,
      during: trace.sense.filter(w => after(w) && w.t < due && (!choice || earlier(w, choice))).length };
  });
}
