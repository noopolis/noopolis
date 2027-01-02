import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

/** The home verb contract admits one occupant to a bathroom. Check the independent
 * settled frames. Keep an overlap open across activity changes, never across missing frames. */
function simultaneousOccupants(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick ?? 1, start = traceStart(trace);
  const present = new Map<string, BodySpan[]>();
  const rows: { earlier: number; t: number; clock: string; place: string; people: string[]; seconds: number }[] = [];
  const last = new Map<string, typeof rows[number]>();
  const visits = (trace.body?.spans ?? []).filter(s => s.room === "bathroom" && s.place && !s.sleeping && s.end > s.begin);
  for (const span of visits.sort((a, b) => a.begin - b.begin)) {
    const others = (present.get(span.place) ?? []).filter(p => p.end > span.begin);
    for (const p of others) {
      if (p.agent === span.agent) continue;
      const people = [span.agent, p.agent].sort();
      const key = JSON.stringify([span.place, ...people]);
      const earlier = start + span.begin * step, until = start + Math.min(p.end, span.end) * step;
      const prev = last.get(key);
      if (prev && prev.t + step === earlier) {
        prev.t = until - step;
        prev.seconds = until - prev.earlier;
      } else {
        const row = { earlier, t: until - step, clock: formatClock(earlier), place: span.place, people, seconds: until - earlier };
        rows.push(row);
        last.set(key, row);
      }
    }
    present.set(span.place, [...others, span]);
  }
  return rows;
}

/** A shut door tells the visitor someone is there. Record any name the tool
 * supplied even if the visitor might have inferred it from an earlier encounter. */
export function doorObservation(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const attempts = trace.action.flatMap(a => {
    if (a.verb !== "go" || a.ok || !a.result.startsWith("The bathroom door is shut")) return [];
    const supplied = /^The bathroom door is shut \u2014 (.+) is inside\./u.exec(a.result)?.[1] ?? null;
    const next = trace.state.find(s => s.agent === a.agent && (s.t > a.t || (s.t === a.t && (s.seq ?? 0) > (a.seq ?? 0)))
      && (s.kind === "go" || s.kind === "sleep" || s.kind === "arrive" || (s.kind === "spot" && ["bathroom", "outside"].includes(s.room))));
    const entry = next?.kind === "spot" && next.room === "bathroom" && next.place === a.place;
    const until = next?.t ?? end;
    const nextPrompt = trace.sense.find(w => w.agent === a.agent && w.t < until
      && (w.t > a.t || (w.t === a.t && (w.seq ?? 0) > (a.seq ?? 0))));
    return [{ agent: a.agent, place: a.place, t: a.t, clock: a.clock, supplied, until,
      stop: entry ? "entered" : next ? "left-or-slept" : "recording-ended",
      nextPromptSec: nextPrompt ? nextPrompt.t - a.t : null }];
  });
  return { attempts, overlaps: simultaneousOccupants(trace), frames: trace.body?.frames ?? 0 };
}
