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
