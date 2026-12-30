import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

/** A visitor who finishes a sentence at the threshold may want to move on.
 * Check for a decision opportunity, without presuming a goodbye or requiring
 * an immediate exit. A missing recording or unknown resident stays unknown. */
export function visitorPauses(trace: BehaviorTrace) {
  const homes = new Map((trace.households ?? []).map(h => [h.home, h.members]));
  const start = traceStart(trace), end = start + trace.durationSec, step = trace.simSecondsPerTick;
  const rows = [];
  for (const s of trace.speech) {
    const { agent, place, t } = s;
    if (s.kind !== "say" || s.spot !== "doorway" || !place || t >= end) continue;
    const members = homes.get(place);
    if (!members?.length || members.includes(agent)) continue;
    const sameTick = trace.action.filter(a => a.agent === agent && a.t === t);
    const moves = ["go", "leave", "board"];
    const moved = sameTick.some(a => moves.includes(a.verb) && a.ok);
    const waited = sameTick.some(a => a.verb === "wait" && a.ok);
    const explicit = sameTick.some(a => a.verb === "say" && a.ok && a.outcomeSource === "explicit");
    const next = trace.sense.find(w => w.agent === agent && w.t < end
      && (w.t > t || w.t === t && (w.seq ?? 0) > (s.seq ?? Infinity)));
    const until = next?.t ?? end;
    const inside = (e: { t: number; agent: string }) => e.agent === agent && e.t > t && e.t < until;
    const active = trace.action.some(inside) || trace.speech.some(inside) || trace.tasks?.some(inside)
      || trace.state.some(e => inside(e) && e.kind !== "dwell" && e.kind !== "encounter");
    const still = step && trace.body?.spans.some(b => b.agent === agent && b.place === place && !b.sleeping
      && !b.activity && !b.taskId && !b.advancing && b.begin * step <= t - start && b.end * step >= until - start);
    const status = moved ? "move" : waited ? "wait" : !explicit || !still || active || until <= t ? "unverified"
      : next ? "observed" : "cutoff";
    const acts = next && trace.action.filter(a => a.agent === agent && a.t === next.t && a.ok);
    const departure = acts?.some(a => moves.includes(a.verb) && a.outcomeSource === "explicit") ?? false;
    const otherSpeech = trace.speech.filter(r => r.kind === "say" && r.agent !== agent && r.place === place
      && r.t > t && r.t < until).length;
    const timing = next?.timing;
    rows.push({ agent, place, earlier: t, t: next?.t ?? Math.max(t, end - 1), clock: s.clock,
      next: next ? formatClock(next.t) : null, seconds: until - t, status, departure, otherSpeech,
      source: timing?.source ?? "unknown", delaySec: timing && timing.source !== "signal" ? timing.delaySec : null,
      lateSec: timing?.lateSec ?? null });
  }
  const offered = rows.filter(r => r.status === "observed");
  return { homes: homes.size, rows, observed: offered.length, cutoff: rows.filter(r => r.status === "cutoff").length,
    long: offered.filter(r => r.seconds >= 180).length };
}
