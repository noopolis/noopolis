import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

/** Observable eating in one room, not inferred from schedules, food talk or proximity to the table.
 * Each row describes a disjoint interval. Durations count room seconds, never person seconds.
 */
export function sharedMeals(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick ?? 1, start = traceStart(trace);
  const eating = (span: BodySpan) => /^eat(?:ing)?(?: |$)/iu.test(span.activity);
  const events = new Map<string, { tick: number; entered: boolean; span: BodySpan }[]>();
  for (const span of trace.body?.spans ?? []) {
    if (!span.place || !span.room || span.sleeping || span.activity === "walking") continue;
    const key = JSON.stringify([span.place, span.room]);
    const changes = events.get(key) ?? [];
    changes.push({ tick: span.begin, entered: true, span }, { tick: span.end, entered: false, span });
    events.set(key, changes);
  }
  const intervals = [];
  for (const changes of events.values()) {
    if (!changes.some(row => eating(row.span))) continue;
    const here = new Map<string, BodySpan>();
    let prior = 0;
    for (const { tick, entered, span } of changes.sort((a, b) => a.tick - b.tick || Number(a.entered) - Number(b.entered))) {
      if (tick > prior && here.size) {
        const eaters = [...here.values()].filter(eating).map(p => p.agent).sort();
        if (eaters.length) intervals.push({ place: span.place, room: span.room, clock: formatClock(start + prior * step),
          seconds: (tick - prior) * step, present: [...here.keys()].sort(), eaters });
      }
      if (entered) here.set(span.agent, span);
      else here.delete(span.agent);
      prior = tick;
    }
  }
  const shared = intervals.filter(i => i.eaters.length >= 2);
  return { intervals, sharedSec: shared.reduce((n, i) => n + i.seconds, 0),
    allPresentEatingSec: shared.filter(i => i.present.length === i.eaters.length).reduce((n, i) => n + i.seconds, 0) };
}
