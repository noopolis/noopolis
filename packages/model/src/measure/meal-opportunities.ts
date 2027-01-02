import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, BodySpan } from "./behavior-types.ts";
import { availableTo } from "./hearing-evidence.ts";
import { formatClock } from "./trace-clock.ts";

export const eating = (span: BodySpan) => !span.sleeping && /^eat(?:ing)?(?: |$)/iu.test(span.activity);
const idle = (b: BodySpan) => !b.sleeping && !b.taskId && /^(?:idle|wait|waiting|standing|none)?$/iu.test(b.activity);
const area = (b: BodySpan) => JSON.stringify([b.place, b.room, b.zone ?? ""]);
const byTime = (a: BodySpan, b: BodySpan) => a.begin - b.begin;
type Meal = { first: BodySpan; end: number; contributors: BodySpan[] };

/** At the start of an observed meal, was someone already waiting within reach?
 * A later decision is an opportunity to notice, not proof of attention or a requirement to join.
 * Only count a continuous, idle bystander once per meal. A gap never creates a new onset. */
export function mealOpportunities(trace: BehaviorTrace) {
  const start = traceStart(trace), step = trace.simSecondsPerTick ?? 1;
  const time = (tick: number) => start + Math.min(tick * step, trace.durationSec);
  const finish = start + trace.durationSec;
  const bodies = new Map<string, BodySpan[]>(), groups = new Map<string, Meal[]>();
  const ordered = [...trace.body?.spans ?? []].sort(byTime);
  for (const b of ordered) {
    const spans = bodies.get(b.agent) ?? [];
    spans.push(b);
    bodies.set(b.agent, spans);
    if (!b.place || !b.room || !eating(b)) continue;
    const meals = groups.get(area(b)) ?? [], prev = meals.at(-1);
    if (prev && b.begin <= prev.end) {
      prev.end = Math.max(prev.end, b.end);
      prev.contributors.push(b);
    } else meals.push({ first: b, end: b.end, contributors: [b] });
    groups.set(area(b), meals);
  }
  const rows = [];
  for (const [where, meals] of groups) for (const { first, end, contributors } of meals) {
    const t = time(first.begin), mealEnd = time(end);
    const prior = bodies.get(first.agent)?.find(s => s.end === first.begin);
    // Do not mistake the start of the recording, or a diner walking into view, for starting a meal.
    if (!prior || eating(prior) || t >= mealEnd) continue;
    for (const [agent, spans] of bodies) {
      const i = spans.findIndex(s => s.begin <= first.begin && first.begin < s.end);
      const body = spans[i], before = spans[i - 1];
      if (!body || !idle(body) || area(body) !== where) continue;
      if (body.begin === first.begin && (!before || before.end !== body.begin || !idle(before) || area(before) !== where)) continue;
      let j = i, last = body;
      while (spans[j + 1]?.begin === last.end) {
        const next = spans[j + 1];
        if (!next || !idle(next) || area(next) !== where) break;
        last = next;
        j++;
      }
      const next = spans[j + 1], known = next?.begin === last.end;
      const at = time(last.end), until = Math.min(mealEnd, at);
      const beganEating = known && next && area(next) === where && eating(next) && at < finish;
      const observedEnd = contributors.some(b => b.end === end && bodies.get(b.agent)?.some(s => s.begin === end));
      const status = until === finish ? "recording-ended" : mealEnd <= at ? (observedEnd ? "meal-ended" : "gap")
        : !known ? "gap" : beganEating ? "joined" : next && area(next) === where ? "occupied" : "left";
      // End-of-tick frames can include the result of a decision. At the final tick of the meal the cue is gone.
      const prompts = trace.sense.filter(w => w.agent === agent && w.t >= t && w.t < mealEnd && (w.t < at || (known && w.t === at)));
      const cue = prompts.find(w => w.promptRecorded && w.visibleTasks?.some(id => contributors.some(b => b.taskId === id
        && w.t >= time(b.begin) && w.t < time(b.end))));
      const firstPrompt = prompts.find(w => w.t > t);
      let earliest = body;
      for (let k = i - 1; k >= 0; k--) {
        const prev = spans[k];
        if (!prev || prev.end !== earliest.begin || !idle(prev) || area(prev) !== where) break;
        earliest = prev;
      }
      const since = time(earliest.begin);
      const lastMeal = spans.findLast(s => s.end <= first.begin && eating(s));
      const action = trace.action.findLast(e => e.agent === agent && e.t >= since && e.t < t && e.ok);
      const heard = trace.speech.flatMap(s => {
        if (s.kind !== "say" || s.place !== first.place || !s.line || s.heardBy?.[agent] !== "clear") return [];
        const ready = availableTo(s, agent);
        if (ready < since || ready >= until) return [];
        const shown = trace.sense.find(w => w.agent === agent && w.t >= ready && w.t < mealEnd && w.t <= at
          && s.line && w.heardLines?.includes(s.line));
        return [{ line: s.line, clock: s.clock, speaker: s.agent, directed: s.to === agent, presented: !!shown }];
      });
      rows.push({ t, clock: formatClock(t), agent, place: first.place, room: first.room, zone: first.zone ?? first.room,
        lastEatingSecAgo: lastMeal ? t - time(lastMeal.end) : null, idleBeforeSec: t - since,
        firstEater: first.agent, observedSec: until - t, until, status, wait: action?.verb === "wait", specificWait: !!action?.reason,
        firstPromptSec: firstPrompt ? firstPrompt.t - t : null, sameTickPrompt: prompts.some(w => w.t === t),
        visibleTaskSec: cue ? cue.t - t : null, visibilityRecorded: prompts.some(w => !!w.promptRecorded && w.visibleTasks !== undefined),
        beganEatingSec: beganEating ? at - t : null, heard });
    }
  }
  return rows.sort((a, b) => a.t - b.t);
}
