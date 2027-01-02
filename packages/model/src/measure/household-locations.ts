import { roomProposal } from "./room-destination.ts";
import { householdSurfaceArea } from "../bundles/place-setup.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan, StateEvent } from "./behavior-types.ts";

const roomAt = (s: string) => householdSurfaceArea(s) ?? s;
const moved = new Set(["arrive", "spot", "go", "sleep", "wake-up"]);
type Point = { agent: string; place: string; t: number; seq?: number; clock: string };

/** A complete movie can still omit a room. For household speech and
 * handling, report whether the actor's location can be compared. If a
 * move follows in the same tick, the prior frame is context only. It
 * cannot prove an error or substitute for a missing current frame. */
export function householdLocations(trace: BehaviorTrace, frame: (agent: string, at: number) => BodySpan | undefined,
  atTick: ReadonlyMap<number, StateEvent[]>) {
  const homes = new Set((trace.households ?? []).map(h => h.home));
  const step = trace.simSecondsPerTick, start = traceStart(trace), end = start + trace.durationSec;
  const empty = () => ({ total: 0, current: 0, earlier: 0, unknown: 0, currentDifferent: 0, earlierDifferent: 0 });
  const speech = empty(), transfers = empty(), handoffs = empty();
  type Observation = { kind: "speech" | "transfer" | "handoff"; partner: string; agent: string; place: string; t: number; earlier: number; clock: string;
    expected: string; observed: string | null; source: "current" | "earlier" | "unknown"; reason: string };
  const review: Observation[] = [];
  function location({ t, seq, place, agent }: Point) {
    const changes = atTick.get(t)?.filter(s => s.agent === agent && !s.initial && moved.has(s.kind)) ?? [];
    const unordered = changes.some(s => s.seq === undefined || seq === undefined || seq === s.seq);
    const later = changes.some(s => (s.seq ?? 0) > (seq ?? 0));
    const earlier = later && step && t - step >= start ? t - step : t;
    const current = frame(agent, t);
    const b = later ? frame(agent, earlier) : current;
    const observed = b?.zone || b?.room || null;
    const reason = !current || !step ? "missing frame or clock" : unordered ? "unknown event order"
      : later && changes.some(s => (s.seq ?? 0) < (seq ?? 0)) ? "between moves"
      : later && (earlier === t || !b) ? "no prior frame"
      : !b?.place || b.place !== place ? "no frame at this home"
      : !observed ? "room absent from frame"
      : "";
    return { observed, earlier, reason, later };
  }

  function observe(row: Point, kind: Observation["kind"], area: string, partner = "") {
    const { agent, place, t, clock } = row;
    if (!homes.has(place) || t < start || t >= end) return;
    const counts = kind === "speech" ? speech : kind === "handoff" ? handoffs : transfers;
    counts.total++;
    const actor = location(row), peer = partner ? location({ ...row, agent: partner }) : null;
    const observed = actor.observed, expected = peer?.observed || area;
    const earlier = Math.min(actor.earlier, peer?.earlier ?? t), later = actor.later || peer?.later;
    const reason = actor.reason || (peer?.reason ? "other person · " + peer.reason : "")
      || (!expected ? "no recorded event area"
        : observed !== expected && (observed === "open room" || expected === "open room") ? "open room without area" : "");
    const source = reason ? "unknown" : later ? "earlier" : "current";
    counts[source]++;
    if (!reason && observed === expected) return;
    if (!reason) counts[later ? "earlierDifferent" : "currentDifferent"]++;
    review.push({ kind, partner, agent, place, t, earlier, clock, expected, observed, source,
      reason: reason || (later ? "different room in previous frame" : "different room in settled frame") });
  }
  const destinations = [];
  for (const s of trace.speech) if (s.kind === "say" && homes.has(s.place) && s.t >= start && s.t < end) {
    const area = s.zone || (s.room === "open room" ? s.room : roomAt(s.room));
    observe(s, "speech", area);
    const proposal = roomProposal(s, area, agent => {
      const p = location({ ...s, agent });
      return p.reason || p.later ? null : p.observed;
    });
    if (proposal) destinations.push(proposal);
  }
  for (const r of trace.transfers ?? []) {
    const partner = r.kind === "hand" ? r.to : r.kind === "take" ? r.from : "";
    if (partner) { observe(r, "handoff", "", partner); continue; }
    const room = ["living room", "bathroom", "bedroom", "kitchen"].includes(r.spot) ? r.spot : householdSurfaceArea(r.spot);
    observe(r, "transfer", room ?? "");
  }
  return { homes: homes.size, destinations, speech, transfers, handoffs, review: review.sort((a, b) => a.t - b.t) };
}
