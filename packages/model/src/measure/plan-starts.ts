import { traceStart } from "./activity-evidence.ts";
import type { BehaviorTrace, TaskEvent } from "./behavior-types.ts";
import { namedWork } from "./task-mentions.ts";

// An explicit first-person future clause can be an intention, prediction,
// joke or reassurance. Review in context. Do not infer a broken promise.
export function planWording(words: string): { activity: string | null; when: "deferred" | "immediate" | "unspecified" } | undefined {
  const text = words.toLowerCase().replaceAll("’", "'").replace(/\s+/gu, " ").trim();
  for (const m of text.matchAll(/(?:^|[.!?,;\u2014]\s*)(?:i(?:'ll| will| am going to|'m going to)) (?:just )?([^.!?;]+)/gu)) {
    const tail = m[1]?.trim();
    if (!tail || /^(?:not|never|probably|maybe|be|have to|try|see if|let you know|keep you|remember|need|think|miss|want)\b/u.test(tail)
      || text[m.index + m[0].length] === "?") continue;
    const prefix = /^[,\u2014]/u.test(m[0]) ? text.slice(0, m.index).split(/[.!?;]/u).at(-1) : "";
    const clause = (prefix ?? "") + " " + tail;
    const deferred = /\b(?:after|once|later|tomorrow|tonight|this afternoon|this evening|when|if|as soon as|until|in (?:a|an|a few|\d+) (?:bit|min|minute|sec|second|hour)s?)\b/u.test(clause);
    const action = tail.split(/[,\u2014]|\s+(?:and|but) (?:i|we|you|he|she|they)\b/u)[0] ?? "";
    const immediate = /\b(?:(?<!for |by |until )now(?! that\b)|right away|immediately|right this (?:second|minute))\b/u.test(action);
    const intent = tail.replace(/^(?:go (?:and )?|(?:right )?now )/u, "");
    const window = /^(?:take a (?:quick )?)?look out(?: of)? (?:the |my )?window\b/u.test(intent);
    const activity = window ? "look outside" : namedWork(intent) ?? null;
    return { activity, when: deferred ? "deferred" : immediate ? "immediate" : "unspecified" };
  }
}

// A broad surface count includes questions and quoted speech. Compare it
// with our narrower clauses and task vocabulary. Neither is a reference
// label for a real intention. Count each line at most once in each column.
export function planCoverage(lines: readonly { text: string }[]) {
  const counts = { segments: lines.length, futureForm: 0, informalForm: 0, possible: 0,
    mapped: 0, immediate: 0, deferred: 0, extraIfInformal: 0, extraMappedIfInformal: 0 };
  for (const { text } of lines) {
    const words = text.toLowerCase().replaceAll("’", "'").replace(/\s+/gu, " ");
    const informal = /\bi(?:'m| am) gonna\b/u.test(words);
    if (informal) counts.informalForm++;
    if (informal || /\bi(?:'ll| will| am going to|'m going to)\b/u.test(words)) counts.futureForm++;
    const phrase = planWording(words);
    if (phrase) {
      counts.possible++;
      if (phrase.activity) counts.mapped++;
      if (phrase.when !== "unspecified") counts[phrase.when]++;
    } else if (informal) {
      const alternative = planWording(words.replace(/\bi(?:'m| am) gonna\b/gu, "i'm going to"));
      if (alternative) counts.extraIfInformal++;
      if (alternative?.activity) counts.extraMappedIfInformal++;
    }
  }
  return counts;
}

/** Follow the first such clause per spoken line for at most five minutes.
 * A new task is observable even if the promised action has no known verb.
 * Keep another person's matching start separate, without inferring delegation.
 * Exclude the end of the recording and count earlier work separately. */
export function planStarts(trace: BehaviorTrace) {
  const end = traceStart(trace) + trace.durationSec;
  const starts = trace.tasks?.filter(t => t.kind === "start") ?? [];
  const ends = new Map(trace.tasks?.filter(t => t.kind !== "start").map(t => [t.taskId, t]));
  return trace.speech.flatMap(line => {
    if (line.kind !== "say") return [];
    const phrase = planWording(line.text);
    if (!phrase) return [];
    const { t: earlier, clock, agent, place } = line;
    const until = Math.min(end, earlier + 300);
    const after = (e: { t: number; seq?: number }) => e.t > earlier || (e.t === earlier && e.seq !== undefined &&
      line.seq !== undefined && e.seq > line.seq);
    const eligible = (e: { t: number; seq?: number }) => after(e) && e.t < end && e.t <= until;
    const matching = (task: TaskEvent) => !!phrase.activity && task.action === phrase.activity;
    const prior = starts.findLast(s => s.agent === agent && (s.t < earlier || (s.t === earlier && line.seq !== undefined && s.seq < line.seq)));
    const terminal = prior && ends.get(prior.taskId);
    const current = prior && (terminal ? after(terminal) : prior.durationSec && prior.t + prior.durationSec > earlier) ? prior : null;
    const event = (s?: TaskEvent) => s ? { agent: s.agent, label: s.label, clock: s.clock, t: s.t, taskId: s.taskId,
      afterSec: s.t - earlier, matches: !phrase.activity ? null : matching(s) } : null;
    const later = starts.filter(eligible);
    const first = event(later.find(s => s.agent === agent));
    const own = later.filter(s => s.agent === agent && matching(s));
    const related = event(own[0]);
    // Only a unique task lifecycle for the speaker can establish an outcome.
    // The same activity can start again after a change of plans.
    const terminals = own.flatMap(s => {
      if (!s.taskId) return [];
      const same = trace.tasks?.filter(t => t.taskId === s.taskId && t.agent === agent) ?? [];
      const [start, stop] = same;
      if (same.length !== 2 || start !== s || !stop || stop.kind === "start" || stop.seq <= s.seq
        || (s.recordedTick !== undefined && stop.recordedTick !== undefined && stop.recordedTick < s.recordedTick)
        || stop.t < s.t || !eligible(stop) || (stop.action && stop.action !== s.action)) return [];
      return [stop];
    });
    const completions = terminals.filter(e => e.kind === "completed").length;
    const interruptions = terminals.length - completions;
    const other = event(later.find(s => place && s.place === place && s.agent !== agent && matching(s)));
    const nextWake = trace.sense.find(w => w.agent === agent && eligible(w));
    return [{ agent, clock, earlier, t: Math.max(earlier, first?.t ?? 0, related?.t ?? 0, other?.t ?? 0),
      starts: own.length, completions, interruptions, unresolved: own.length - terminals.length,
      line: line.line ?? null, ...phrase, fullWindow: end > earlier + 300, observedAfterSec: Math.max(0, until - earlier), current: event(current ?? undefined),
      first, related, other, nextWakeSec: nextWake ? nextWake.t - earlier : null }];
  });
}
