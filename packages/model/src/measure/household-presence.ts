import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

function location(span: BodySpan | undefined, home: string) {
  if (!span) return "unknown";
  if (!span.place) return span.activity === "walking" ? "away" : "unknown";
  if (span.place !== home) return "away";
  if (!span.room) return "unknown";
  return span.room === "outside" || span.room === "doorway" ? "threshold" : "inside";
}

type Presence = "together" | "threshold" | "away" | "unknown" | "elsewhere";
interface Period { from: number; until: number; state: Presence }

/** Measure other household members' physical presence. A visitor or sibling
 * may be there. These periods say nothing about responsibility or supervision. */
export function householdPresence(trace: BehaviorTrace) {
  const start = traceStart(trace), step = trace.simSecondsPerTick;
  const frames = trace.body?.spans ?? [];
  return (trace.households ?? []).flatMap(({ home, members, children }) => children.map(child => {
    const peers = members.filter(id => id !== child);
    const relevant = frames.filter(f => members.includes(f.agent)).sort((a, b) => a.begin - b.begin);
    const bounds = new Set([0, trace.durationSec]);
    if (step) for (const f of relevant) {
      for (const t of [f.begin, f.end]) if (t > 0 && t * step < trace.durationSec) bounds.add(t * step);
    }
    const times = [...bounds].sort((a, b) => a - b);
    const active = new Map<string, BodySpan>();
    const periods: Period[] = [];
    const seconds: Record<Presence, number> = { together: 0, threshold: 0, away: 0, unknown: 0, elsewhere: 0 };
    let index = 0;
    for (const [i, from] of times.entries()) {
      const until = times[i + 1];
      if (until === undefined) break;
      const tick = step ? from / step : 0;
      if (step) while (index < relevant.length) {
        const b = relevant[index];
        if (!b || b.begin > tick) break;
        active.set(b.agent, b);
        index++;
      }
      const at = (id: string) => {
        const b = active.get(id);
        return location(b && tick < b.end ? b : undefined, home);
      };
      const here = at(child), others = peers.map(at);
      const state: Presence = here === "unknown" ? "unknown" : here !== "inside" ? "elsewhere"
        : others.includes("inside") ? "together" : !peers.length || others.includes("unknown") ? "unknown"
          : others.includes("threshold") ? "threshold" : "away";
      seconds[state] += until - from;
      const prev = periods.at(-1);
      if (prev?.state === state) prev.until = until;
      else periods.push({ from, until, state });
    }
    const intervals = periods.flatMap((p, i) => {
      if (!step || (p.state !== "away" && p.state !== "threshold")) return [];
      const visitors = new Set(frames.filter(b => !members.includes(b.agent) && b.begin * step < p.until
        && b.end * step > p.from && location(b, home) === "inside").map(b => b.agent));
      return [{ earlier: start + p.from, t: start + p.until, clock: formatClock(start + p.from), seconds: p.until - p.from,
        state: p.state, before: periods[i - 1]?.state ?? "start", after: periods[i + 1]?.state ?? "cutoff",
        visitorsSeenInside: [...visitors].sort() }];
    });
    return { home, child, peers, seconds, intervals };
  }));
}
