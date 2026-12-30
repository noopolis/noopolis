import { pairedMealStarts } from "./meal-starts.ts";
import { eating, mealOpportunities } from "./meal-opportunities.ts";
import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import { formatClock } from "./trace-clock.ts";

/** Observable eating in one room, not inferred from schedules, food talk or proximity to the table.
 * Each row describes a disjoint interval. Durations count room seconds, never person seconds.
 */
export function sharedMeals(trace: BehaviorTrace) {
  const step = trace.simSecondsPerTick ?? 1, start = traceStart(trace);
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
        const seconds = Math.min(tick * step, trace.durationSec) - Math.max(0, prior * step);
        if (eaters.length && seconds > 0) intervals.push({ t: start + prior * step, place: span.place, room: span.room, clock: formatClock(start + prior * step),
          seconds, present: [...here.keys()].sort(), eaters });
      }
      if (entered) here.set(span.agent, span);
      else here.delete(span.agent);
      prior = tick;
    }
  }
  const shared = intervals.filter(i => i.eaters.length >= 2);
  const overlaps = new Map<string, { place: string; room: string; first: string; second: string; seconds: number }>();
  for (const { place, room, eaters, seconds } of shared) for (const [i, first] of eaters.entries()) {
    for (const second of eaters.slice(i + 1)) {
      const key = JSON.stringify([place, room, first, second]);
      const pair = overlaps.get(key) ?? { place, room, first, second, seconds: 0 };
      pair.seconds += seconds;
      overlaps.set(key, pair);
    }
  }
  return { intervals, starts: pairedMealStarts(trace), company: company(trace, intervals), pairs: [...overlaps.values()], opportunities: mealOpportunities(trace), sharedSec: shared.reduce((n, i) => n + i.seconds, 0),
    allPresentEatingSec: shared.filter(i => i.present.length === i.eaters.length).reduce((n, i) => n + i.seconds, 0) };
}

type Interval = { t: number; place: string; room: string; seconds: number; present: string[]; eaters: string[] };

/** Continuous stretches with company in the same room, measured per eater. Count only
 * prompts and actions strictly inside the stretch. An onset decision can start the meal
 * or bring the other person in. A bystander might still be busy or out of arm's reach. */
function company(trace: BehaviorTrace, intervals: Interval[]) {
  type Visit = { agent: string; place: string; room: string; t: number; until: number; withAnotherEaterSec: number };
  const last = new Map<string, Visit>(), visits: Visit[] = [];
  for (const { t, seconds, place, room, present, eaters } of intervals) {
    if (present.length < 2) continue;
    for (const agent of eaters) {
      const key = JSON.stringify([place, room, agent]);
      let visit = last.get(key);
      if (visit?.until !== t) {
        visit = { agent, place, room, t, until: t, withAnotherEaterSec: 0 };
        last.set(key, visit);
        visits.push(visit);
      }
      visit.until = t + seconds;
      if (eaters.length > 1) visit.withAnotherEaterSec += seconds;
    }
  }
  return visits.map(v => {
    const within = (e: { agent: string; t: number }) => e.agent === v.agent && e.t > v.t && e.t < v.until;
    const prompts = trace.sense.filter(within);
    return { ...v, clock: formatClock(v.t), seconds: v.until - v.t,
      firstPromptSec: prompts[0] ? prompts[0].t - v.t : null, prompts: prompts.length,
      lines: trace.speech.filter(e => e.kind === "say" && within(e)).length,
      waits: trace.action.filter(e => e.verb === "wait" && e.ok && within(e)).length };
  }).sort((a, b) => a.t - b.t);
}
