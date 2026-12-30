import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, StateEvent } from "./behavior-types.ts";

function later(e: StateEvent, start: StateEvent) {
  return e.t > start.t || e.t === start.t && e.seq !== undefined && start.seq !== undefined && e.seq > start.seq;
}

/** A front door and sofa can share a room label. Keep the declared spot,
 * the room used for hearing, and any later interior destination distinct.
 * Presence uses the settled frame of the event, not a guess about permission. */
export function homeArrivals(trace: BehaviorTrace) {
  const houses = new Map((trace.households ?? []).map(h => [h.home, h.members]));
  const start = traceStart(trace), end = start + trace.durationSec, step = trace.simSecondsPerTick;
  const resident = (members: string[], place: string, t: number) => {
    if (!step || !trace.body?.frames) return "unknown";
    const tick = (t - start) / step;
    const positions = members.map(id => trace.body?.spans.find(b => b.agent === id && b.begin <= tick && tick < b.end));
    if (positions.some(b => b?.place === place)) return "present";
    if (positions.some(b => !b || (!b.place && b.activity !== "walking"))) return "unknown";
    return "away";
  };
  const rows = [];
  for (const r of trace.state) {
    if (r.kind !== "arrive" || r.initial || r.t <= start || r.t >= end) continue;
    const { agent, place } = r, members = houses.get(place);
    if (!agent || !members?.length || members.includes(agent)) continue;
    const events = trace.state.filter(x => x.agent === agent && later(x, r) && x.t < end);
    const leave = events.find(x => x.kind === "go" || x.kind === "arrive");
    const interior = events.find(x => x.kind === "spot" && x.place === place && !!x.spot &&
      !["outside", "doorway", "entrance"].includes(x.spot) && (!leave || later(leave, x)));
    rows.push({ agent, place, earlier: r.t, clock: r.clock, spot: r.spot || null, room: r.room || null,
      residents: resident(members, place, r.t), departure: leave?.kind === "go" ? leave.clock : null,
      interior: interior ? { spot: interior.spot, t: interior.t, clock: interior.clock,
        residents: resident(members, place, interior.t) } : null,
      t: interior?.t ?? leave?.t ?? Math.max(r.t, end - (step ?? 1)) });
  }
  return rows;
}
