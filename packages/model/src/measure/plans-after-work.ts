import { traceStart, type activityEvidence } from "./activity-evidence.ts";
import type { BehaviorTrace } from "./behavior-types.ts";
import { namedWork } from "./task-mentions.ts";

// A quoted intention, a second serving, a new errand or an invitation
// to join in may all be perfectly ordinary. This is a review index.
export function workProposal(words: string) {
  const text = words.toLowerCase().replaceAll("’", "'").replace(/\s+/gu, " ").trim();
  const lead = /(?:^|[.!?,;\u2014]\s*)(i(?:'ll| will| am going to|'m going to)|let me|let's|let us|we(?:'ll| will| are going to|'re going to)) (?:just )?(?:go (?:and )?)?([^.!?;]+)/gu;
  for (const match of text.matchAll(lead)) {
    const [, person, clause] = match;
    if (!person || !clause || text[match.index + match[0].length] === "?") continue;
    const activity = namedWork(clause);
    if (!activity || (activity === "check fridge" && /fridge (?:magnet|door|light|handle|shelf)\b/u.test(clause))) continue;
    return { activity, form: person === "let me" || person.startsWith("i") ? "own" : "shared" };
  }
}

type Moment = { t: number; seq?: number };
const before = (x: Moment, y: Moment) => x.t < y.t ||
  (x.t === y.t && x.seq !== undefined && y.seq !== undefined && x.seq < y.seq);

/** First mapped clause per spoken line. Look back up to five minutes
 * for the speaker's own last verified completion here. Count distinct
 * completions too, so repeated offers cannot masquerade as more work.
 * A recorded wake does not prove the person retained the result. */
export function plansAfterWork(trace: BehaviorTrace, work: ReturnType<typeof activityEvidence>) {
  const start = traceStart(trace), end = start + trace.durationSec;
  const invalid = new Set(work.errors.map(e => e.taskId));
  const tasks = trace.tasks ?? [];
  const origins = new Map(tasks.filter(e => e.kind === "start").map(e => [e.taskId, e]));
  const done = tasks.filter(e => {
    const first = origins.get(e.taskId);
    return e.kind === "completed" && first && first.taskId && first.durationSec && first.t >= start && before(first, e)
      && e.place && first.place === e.place && first.agent === e.agent && e.action && first.action === e.action
      && e.label === first.label && !invalid.has(e.taskId);
  });
  const rows = [];
  let proposals = 0, located = 0;
  for (const line of trace.speech) {
    if (line.kind !== "say" || line.t < start || line.t >= end) continue;
    const phrase = workProposal(line.text);
    if (!phrase) continue;
    proposals++;
    if (!line.agent || !line.place) continue;
    located++;
    const last = done.findLast(e => e.agent === line.agent && e.place === line.place && e.action === phrase.activity
      && before(e, line) && line.t - e.t <= 300);
    if (!last) continue;
    const intervening = trace.sense.filter(w => w.agent === line.agent && before(last, w) && before(w, line));
    const elsewhere = intervening.some(w => w.place && w.place !== line.place);
    const next = tasks.find(e => e.kind === "start" && e.agent === line.agent && e.place === line.place && e.action === phrase.activity
      && before(line, e) && e.t < end && e.t - line.t <= 60 && e.taskId && !invalid.has(e.taskId));
    rows.push({ agent: line.agent, place: line.place, earlier: last.t, t: line.t, clock: line.clock,
      afterSec: line.t - last.t, taskId: last.taskId, line: line.line ?? null, wakes: intervening.length,
      elsewhere, anotherStartSec: next ? next.t - line.t : null, cutShort: !next && line.t + 60 >= end, ...phrase });
  }
  return { rows, summary: { proposals, located, matches: rows.length, completions: new Set(rows.map(r => r.taskId)).size,
    elsewhere: rows.filter(r => r.elsewhere).length, anotherStart: rows.filter(r => r.anotherStartSec !== null).length,
    cutShort: rows.filter(r => r.cutShort).length, sameTick: rows.filter(r => !r.afterSec).length, shared: rows.filter(r => r.form === "shared").length } };
}
