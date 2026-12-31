import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { workPhrases } from "./work-phrases.ts";
import { futures } from "./first-person-reuse.ts";
import { heardPhrase, phraseReuse } from "./phrase-reuse.ts";
import type { ContextLine } from "./reply-pairs.ts";

// Search aid only. A word after a verb can be a modifier. A speaker can
// renew a reasonable offer or remind a new listener, even in the same room.
export type WorkRule = "brief" | "phrase";
function ownWork<T extends ContextLine>(lines: readonly T[], rule: WorkRule) {
  type Entry = { line: T; work: ReturnType<typeof futures> };
  const recent = new Map<string, Entry[]>(), rows = [];
  let last = -Infinity, eligible = 0, opportunities = 0;
  for (const line of lines) {
    if (!Number.isFinite(line.start) || line.start < last) throw Error("Expected chronological speech");
    last = line.start;
    if (!line.speaker) continue;
    const work = rule === "brief" ? futures(line.text, "work") : workPhrases(line.text);
    if (!work.size) continue;
    eligible++;
    const window = (recent.get(line.speaker) ?? []).filter(e => line.start - e.line.start <= 300);
    recent.set(line.speaker, [...window, { line, work }]);
    const prior = window.filter(e => e.line.start < line.start);
    if (!prior.length) continue;
    opportunities++;
    const keys = [...work.keys()];
    const first = prior.findLast(e => keys.some(k => e.work.has(k)));
    if (!first) continue;
    const shared = keys.filter(k => first.work.has(k));
    // Never add unrelated repetitions together when a line mentions two jobs.
    const mentions = 1 + Math.max(...shared.map(k => prior.filter(e => e.work.has(k)).length));
    rows.push({ first, next: { line, work }, shared, mentions });
  }
  return { eligible, opportunities, rows };
}

export function ownWorkCounts(lines: readonly ContextLine[], rule: WorkRule = "brief") {
  const { rows, eligible, opportunities } = ownWork(lines, rule);
  const literal = new Set(phraseReuse(lines).rows.map(r => r.next));
  return { eligible, opportunities, matches: rows.length, thirdOrLater: rows.filter(r => r.mentions >= 3).length,
    additional: rows.filter(r => !literal.has(r.next.line)).length };
}

const before = (a: { t: number; seq?: number | undefined }, b: { t: number; seq?: number | undefined }) =>
  a.t < b.t || a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq;

/** Compare the most recent earlier match. The listener needs the whole
 * first-person span on both occasions. The earlier prompt must precede
 * the repetition. A task start between lines can be unrelated work. */
export function repeatedWork(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const speech = trace.speech.filter(s => s.kind === "say");
  const seen = new Set<string>(), duplicates = new Set<string>();
  for (const { line } of speech) if (line) {
    if (seen.has(line)) duplicates.add(line);
    seen.add(line);
  }
  const id = (s: SpeechEvent) => s.line && !duplicates.has(s.line) ? s.line : null;
  const lines = speech.filter(s => Number.isFinite(s.t)).map(s => ({
    s, room: s.place, speaker: s.agent, start: s.t, text: s.text,
  })).sort((a, b) => a.start - b.start || (a.s.seq ?? 0) - (b.s.seq ?? 0));
  const literal = new Set(phraseReuse(lines).rows.map(r => r.next));
  const starts = trace.tasks?.filter(s => s.kind === "start") ?? [];
  function measure(rule: WorkRule) {
    const { eligible, opportunities, rows: matches } = ownWork(lines, rule);
    const rows = matches.map(({ first, next, shared, mentions }) => {
      const a = first.line.s, b = next.line.s;
      const source = id(a), line = id(b);
      const whole = (e: typeof first, listener: string, k: string) =>
        e.work.get(k)?.some(p => heardPhrase(e.line.s, listener, p) === "whole");
      const heard = source && line ? Object.keys(a.heardBy ?? {}).filter(person => person !== a.agent &&
        shared.some(k => whole(first, person, k) && whole(next, person, k))) : [];
      const shown = heard.filter(person => prompts.rows.some(p => p.line === source && p.agent === person
        && p.status === "verified" && before(p, b)));
      const target = a.to && b.to ? (a.to === b.to ? "same" : "changed") : "unknown";
      const task = starts.some(e => e.agent === a.agent && before(a, e) && before(e, b));
      return { agent: b.agent, earlier: a.t, t: b.t, source, line, mentions, heard, shown, target, task, additional: !literal.has(next.line) };
    });
    return { rows, summary: { eligible, opportunities, matches: rows.length, thirdOrLater: rows.filter(r => r.mentions >= 3).length,
      additional: rows.filter(r => r.additional).length, common: rows.filter(r => r.heard.length).length,
      shown: rows.filter(r => r.shown.length).length, additionalCommon: rows.filter(r => r.additional && r.heard.length).length,
      sameTarget: rows.filter(r => r.target === "same").length, changedTarget: rows.filter(r => r.target === "changed").length,
      interveningStart: rows.filter(r => r.task).length } };
  }
  const brief = measure("brief"), phrase = measure("phrase");
  return { ...brief, phrase };
}
