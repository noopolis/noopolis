import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import { traceStart } from "./activity-evidence.ts";
import { eating } from "./meal-opportunities.ts";
import { formatClock } from "./trace-clock.ts";

/** Each pair of overlapping, continuous eating intervals supplies one onset
 * difference. Count a start only after an adjacent non-eating sample. A
 * newcomer, a missing frame or a change to the display is not a new start. */
export function pairedMealStarts(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick ?? 1, start = traceStart(trace);
  const time = (tick: number) => start + Math.min(trace.durationSec, tick * step);
  const prior = new Map<string, BodySpan>();
  const meals: (BodySpan & { known: boolean })[] = [];
  const active = new Map<string, BodySpan>();
  for (const span of [...trace.body?.spans ?? []].sort((a, b) => a.begin - b.begin || a.agent.localeCompare(b.agent))) {
    const { agent, place, room, begin } = span;
    const previous = prior.get(agent), current = active.get(agent);
    prior.set(agent, span);
    if (!place || !room || !eating(span) || span.end <= begin) {
      active.delete(agent);
      continue;
    }
    if (current && current.end === begin && current.place === place && current.room === room) {
      current.end = span.end;
    } else {
      const known = begin > 0 && previous?.end === begin && !eating(previous);
      const meal = { ...span, known };
      meals.push(meal);
      active.set(agent, meal);
    }
  }
  const rows = [];
  for (const [i, a] of meals.entries()) for (const b of meals.slice(i + 1)) {
    if (b.begin >= a.end) break;
    if (a.agent === b.agent || a.place !== b.place || a.room !== b.room) continue;
    const earlier = time(a.begin), t = time(b.begin), until = time(Math.min(a.end, b.end));
    if (until <= t) continue;
    const during = (s: { t: number; agent: string }) => s.t > t && s.t < until && (s.agent === a.agent || s.agent === b.agent);
    rows.push({ earlier, t, clock: formatClock(t), place: a.place, room: a.room, first: a.agent, second: b.agent,
      gapSec: a.known && b.known ? t - earlier : null, overlapSec: until - t,
      prompts: trace.sense.filter(during).length, speech: trace.speech.filter(s => s.kind === "say" && during(s)).length });
  }
  return rows;
}
