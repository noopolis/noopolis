import type { BehaviorTrace, BodyRecord } from "./behavior-types.ts";
import { outsideEncounter, walkingPoint } from "./passing-hearing.ts";
import { tripIndex, type TripRow } from "./trip-results.ts";

type Raw = Record<string, unknown>;
type Leg = { trip: TripRow; to: string };
type Start = { tick: number; agent: string; leg?: Leg };
export interface WalkingPair {
  agent: string; peer: string;
  /** Event numbers of the two submitted requests, in actor order. */
  first: number; next: number;
  firstTick: number; lastTick: number; firstOutsideTick: number | null;
  overlap: number; measured: number; outside: number;
  minM: number | null; maxM: number | null; longestOutsideFrames: number;
}

/** Only two confirmed walks to the same destination can create a sample. Refusals
 * preserve the old trip. Ambiguous changes end attribution until a new
 * positive receipt. Frame ticks cannot identify a second session. */
function departures(events: readonly Raw[]) {
  const starts: Start[] = [];
  let seen = false;
  for (const e of events) {
    if (e.kind === "session" && seen) return [];
    if (e.kind === "trip-request") seen = true;
  }
  for (const trip of tripIndex(events).rows) {
    if (trip.status === "rejected") continue;
    const request = events[trip.first - 1];
    const tick = trip.next === null ? request?.tick : events[trip.next - 1]?.tick;
    if (typeof tick !== "number" || !Number.isSafeInteger(tick) || tick < 0) return [];
    const start: Start = { tick, agent: trip.agent };
    if (trip.status === "accepted" && trip.namedWith && typeof request?.to === "string")
      start.leg = { trip, to: request.to };
    starts.push(start);
  }
  return starts.sort((a, b) => b.tick - a.tick);
}

const obj = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);

/** Keep one row per observed pair of journeys. A missing coordinate never
 * makes two walkers neighbours. A gap breaks a run of consecutive samples. */
export function walkingPairSampler(events: readonly Raw[], step: number, body: BodyRecord) {
  if (!Number.isFinite(step) || step <= 0 || !events.some(e => e.kind === "trip-request" && Array.isArray(e.with) && e.with.length)) return;
  const starts = departures(events), legs = new Map<string, Leg>();
  const pairs = new Map<string, { row: WalkingPair; run: number }>();
  if (!starts.length) return;
  return (tick: number, agents: unknown[], scale: number) => {
    const changed = new Map<string, number>();
    while (starts.length && (starts.at(-1)?.tick ?? Infinity) <= tick) {
      const start = starts.pop();
      if (!start) break;
      const { agent, leg } = start;
      if (leg && changed.get(agent) !== start.tick) legs.set(agent, leg);
      else legs.delete(agent);
      changed.set(agent, start.tick);
    }
    if (!legs.size) return;
    const here = new Map<string, Raw>();
    for (const a of agents) {
      if (!obj(a) || typeof a.id !== "string") continue;
      const leg = legs.get(a.id);
      if (!leg) continue;
      if (a.place || a.to !== leg.to || a.vehicleId || a.service || a.sleeping) legs.delete(a.id);
      else here.set(a.id, a);
    }
    for (const [agent, a] of here) {
      const left = legs.get(agent);
      if (!left) continue;
      for (const peer of left.trip.namedWith ?? []) {
        if (peer <= agent) continue;
        const b = here.get(peer), right = legs.get(peer);
        if (!b || right?.to !== left.to || !right.trip.namedWith?.includes(agent)) continue;
        const first = left.trip.first, next = right.trip.first, key = first + "/" + next;
        let pair = pairs.get(key);
        if (!pair) {
          pair = { run: 0, row: { agent, peer, first, next, firstTick: tick, lastTick: tick, firstOutsideTick: null,
            overlap: 0, measured: 0, outside: 0, minM: null, maxM: null, longestOutsideFrames: 0 } };
          pairs.set(key, pair);
          (body.walkingPairs ??= []).push(pair.row);
        }
        const { row } = pair;
        if (row.lastTick + 1 !== tick) pair.run = 0;
        row.lastTick = tick;
        row.overlap++;
        const p = walkingPoint(a), q = walkingPoint(b);
        if (!p || !q) { pair.run = 0; continue; }
        const horizontal = Math.hypot(p[0] - q[0], p[2] - q[2]) * scale, vertical = Math.abs(p[1] - q[1]) * scale;
        const metres = Math.round(Math.hypot(horizontal, vertical) * 10) / 10;
        if (!Number.isFinite(metres)) { pair.run = 0; continue; }
        row.measured++;
        row.minM = Math.min(row.minM ?? metres, metres);
        row.maxM = Math.max(row.maxM ?? metres, metres);
        if (!outsideEncounter(horizontal, vertical)) { pair.run = 0; continue; }
        row.outside++;
        row.firstOutsideTick ??= tick;
        row.longestOutsideFrames = Math.max(row.longestOutsideFrames, ++pair.run);
      }
    }
  };
}

export function walkingPairs(trace: BehaviorTrace) {
  const named = trace.trips?.filter(t => t.namedWith) ?? [];
  const rows = trace.body?.walkingPairs ?? [];
  let overlap = 0, measured = 0, outside = 0;
  for (const row of rows) {
    overlap += row.overlap;
    measured += row.measured;
    outside += row.outside;
  }
  return { rows, summary: { named: named.length, confirmed: named.filter(t => t.status === "accepted").length,
    pairs: rows.length, overlap, measured, outside, unknown: overlap - measured } };
}
