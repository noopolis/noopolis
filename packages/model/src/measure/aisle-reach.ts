import { GROCERY_WALK_MPS, groceryPoint, groceryWalk } from "../bundles/grocery-floor.ts";
import type { BehaviorTrace } from "./behavior-types.ts";

type Leg = { from: string; to: string; t: number; metres: number; seconds: number; tracked: boolean };
type Position = { place: string; spot: string; walking: boolean; leg?: Leg };

/** A legacy spot alone marks the earliest possible departure. New recordings
 * also mark departure separately from arrival. Don't count a second spot
 * inspection as a second trip. Only compare explicit positions on this layout. */
export function aisleReach(trace: BehaviorTrace) {
  const picks = trace.action.filter(a => a.verb === "pick" && a.ok && !a.outcomeSource);
  const position = new Map<string, Position>();
  const rows = [];
  const places = new Set(picks.map(p => p.place));
  const cuts = trace.sessionStarts ?? [];
  let cut = 0;
  if (picks.length && trace.simSecondsPerTick === 1) {
    const changes = trace.state.filter(e => ["arrive", "spot", "sleep", "go"].includes(e.kind));
    const events = [...picks, ...changes].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    for (const event of events) {
      const { place, agent, seq, t } = event;
      if (seq === undefined) continue;
      while ((cuts[cut] ?? Infinity) <= seq) { position.clear(); cut++; }
      const prev = position.get(agent);
      if ("verb" in event) {
        const leg = prev?.leg;
        if (!prev || !leg || prev.place !== place || leg.to !== event.section || t < leg.t) continue;
        const elapsedSec = t - leg.t;
        const status = prev.walking ? "in transit" : elapsedSec < leg.seconds ? "early" : "elapsed";
        rows.push({ earlier: leg.t, t, agent, place, item: event.item, from: leg.from, to: leg.to, seq,
          metres: leg.metres, expectedSec: leg.seconds, elapsedSec, status, tracked: leg.tracked });
        continue;
      }
      if (event.kind === "go" || event.kind === "sleep" || !place || !places.has(place)) {
        position.delete(agent);
        continue;
      }
      const spot = event.aisleTo ?? event.spot, walking = !!event.aisleTo;
      if (event.kind === "arrive" || !prev || prev.place !== place) {
        position.set(agent, { place, spot, walking });
        continue;
      }
      if (prev.spot === spot) {
        if (!walking) prev.walking = false;
        continue;
      }
      const from = groceryPoint(prev.spot), to = groceryPoint(spot);
      const next: Position = { place, spot, walking };
      if (from && to && !prev.walking)
        next.leg = { ...groceryWalk(from, to), from: prev.spot, to: spot, t, tracked: walking };
      position.set(agent, next);
    }
  }
  return { picks: picks.length, compared: rows.length, referenceMps: GROCERY_WALK_MPS,
    early: rows.filter(r => r.status === "early").length, moving: rows.filter(r => r.status === "in transit").length, rows };
}
