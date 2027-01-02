import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";

const words = (s: string) => s.toLowerCase().replaceAll("’", "'").replace(/\s+/gu, " ").trim();
const local = (s: SpeechEvent) => s.kind === "say" && s.place && !s.place.startsWith("passing:");
const before = (a: { t: number; seq?: number }, b: SpeechEvent) => a.t < b.t ||
  (a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq);

// A registered home may be only one of several places the person calls
// home. Expose the setting to the reader. Never rewrite or reject the line.
export function headingHome(trace: BehaviorTrace) {
  const rows = [];
  for (const s of trace.speech) {
    if (!local(s)) continue;
    const text = words(s.text);
    if (!/(?:^|[.!?]\s*|^(?:ok(?:ay)?|well|bye|hey), )i(?:'m| am) (?:going|heading|walking|coming) (?:back )?home(?: (?:now|right now))?(?:[.!]|$)/u.test(text)) continue;
    const homes = trace.households?.filter(h => h.members.includes(s.agent)) ?? [];
    const atHome = homes.length ? homes.some(h => h.home === s.place) : null;
    rows.push({ agent: s.agent, clock: s.clock, t: s.t, earlier: s.t, line: s.line ?? null, place: s.place, room: s.room, atHome });
  }
  return rows;
}

export function mealClaim(text: string) {
  for (const sentence of words(text).split(/(?<=[.!?])\s+/u)) {
    if (/\b(?:if|once|when|after|until|unless|suppose|assuming|whenever)\b/u.test(sentence)) continue;
    const match = /(?:^|[,:\u2014]\s*)(?:your |the |our )?(breakfast|lunch|dinner|supper|food|meal)(?:'s| is) (?:ready|served)[,.!]?$/u.exec(sentence);
    if (match?.[1]) return match[1];
  }
  return;
}

// A snack, cold breakfast or meal prepared before the recording may be
// available. Keep kitchen activity, portions and actual cues separate.
// Later finishes never explain what a resident could have known earlier.
export function mealReadiness(trace: BehaviorTrace, errors: readonly { taskId: string }[],
  stockAt: (line: SpeechEvent) => { balance: number | null; upper: number | null }) {
  const rows = [];
  const invalid = new Set(errors.map(e => e.taskId));
  const first = traceStart(trace);
  for (const line of trace.speech) {
    if (!local(line)) continue;
    const meal = mealClaim(line.text);
    if (!meal) continue;
    const prior = (trace.tasks ?? []).filter(t => t.place === line.place && before(t, line));
    const cue = trace.sense.findLast(p => p.agent === line.agent && p.t === line.t && before(p, line));
    const shown = cue?.promptRecorded ? cue.visibleTasks : undefined;
    const attempts = prior.flatMap(task => {
      if (task.kind !== "start" || !/^(?:cook|heat food|get snack)\b/u.test(task.label)) return [];
      const end = prior.find(t => t.kind !== "start" && t.taskId === task.taskId);
      if (line.t - (end ?? task).t > 900) return [];
      const status = !task.taskId || invalid.has(task.taskId) ? "unverified" : end ? end.kind
        : task.durationSec && task.t + task.durationSec > line.t ? "underway" : "unverified";
      return [{ agent: task.agent, t: task.t, label: task.label, status, elapsedSec: (end?.t ?? line.t) - task.t,
        visibleAtDecision: shown && task.taskId ? shown.includes(task.taskId) : null }];
    });
    const { balance, upper } = stockAt(line);
    rows.push({ meal, agent: line.agent, place: line.place, clock: line.clock, t: line.t, line: line.line ?? null,
      earlier: attempts[0]?.t ?? line.t, observedBeforeSec: Math.min(900, line.t - first), attempts,
      completed: attempts.some(a => a.status === "completed"), prepared: balance, unclaimedUpperBound: upper });
  }
  return rows;
}

// Narrow English review cue. A meal can be early, and the speaker may be describing time outside the recording.
export function completedMealToday(text: string): string | undefined {
  const line = words(text);
  if (/[“”"]/u.test(line)) return undefined;
  for (const sentence of line.split(/[.!;]\s+/u)) {
    if (/\?|\b(?:if|wish|said|says|suppose|imagine|pretend)\b/u.test(sentence)) continue;
    for (const clause of sentence.split(" and ")) {
      const actor = /^(today,? )?(?:i|we)(?:'ve| have)? (?:just |already )?/u.exec(clause);
      if (!actor) continue;
      const action = /^(?:had|finished|(?:ate|eaten)(?: (?:it|them|that|those|some|one|the leftovers) for)?) /u.exec(clause.slice(actor[0].length));
      if (!action) continue;
      const report = /^(breakfast|lunch|dinner|supper)( today)?[.!]?(?:$|, )/u.exec(clause.slice(actor[0].length + action[0].length));
      if (report && (actor[1] || report[2])) return report[1];
    }
  }
  return undefined;
}

export function reportedMeals(trace: BehaviorTrace) {
  const previous = new Map<string, SpeechEvent>();
  const rows = [];
  let spoken = 0;
  for (const s of trace.speech) {
    if (s.kind !== "say") continue;
    spoken++;
    const meal = completedMealToday(s.text);
    if (!meal) continue;
    const key = JSON.stringify([s.agent, s.place, words(s.text)]);
    const prior = previous.get(key);
    previous.set(key, s);
    const repeat = prior && s.t >= prior.t && s.t - prior.t <= 60 && Math.floor(prior.t / 86400) === Math.floor(s.t / 86400) ? prior : undefined;
    const beforeNoon = s.declaredMinute === undefined ? null : s.declaredMinute < 720;
    rows.push({ agent: s.agent, line: s.line ?? null, meal, clock: s.clock, t: s.t, earlier: repeat?.t ?? s.t,
      repeatAfterSec: repeat ? s.t - repeat.t : null, beforeNoon, review: beforeNoon === true && meal !== "breakfast" });
  }
  return { rows, summary: { spoken, reports: rows.length, unknownClock: rows.filter(r => r.beforeNoon === null).length,
    laterMealBeforeNoon: rows.filter(r => r.review).length, repeatedWithinMinute: rows.filter(r => r.repeatAfterSec !== null).length } };
}
