import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { heardPhrase, joinedContributions, phraseTokens } from "./phrase-reuse.ts";
import type { ContextLine } from "./reply-pairs.ts";

function parts<T extends ContextLine>(line: T) {
  const tokens = phraseTokens(line.text);
  const phrases = new Set<string>();
  for (let i = 5; i < tokens.length; i++) phrases.add(tokens.slice(i - 5, i + 1).join(" "));
  return { line, phrases, normalized: tokens.join(" ") };
}

/** A later speaker uses six words of a different voice in the same
 * channel. Keep every possible predecessor. A quotation, an ordinary
 * repair or two people with a shared plan can give the same result. */
export function crossSpeakerPhrases<T extends ContextLine>(lines: readonly T[]) {
  type Point = ReturnType<typeof parts<T>>;
  const recent = new Map<string, Point[]>();
  const rows: { next: T; matches: { first: T; identical: boolean; phrases: string[] }[] }[] = [];
  const ties = new Set<string>();
  let last = -Infinity, eligible = 0, opportunities = 0;
  for (const line of lines) {
    if (!Number.isFinite(line.start) || line.start < last) throw Error("Expected chronological speech");
    last = line.start;
    const current = parts(line);
    if (!line.room || !line.speaker || !current.phrases.size) continue;
    eligible++;
    const prior = (recent.get(line.room) ?? []).filter(p => line.start - p.line.start <= 30);
    const other = prior.filter(p => p.line.speaker !== line.speaker);
    const earlier = other.filter(p => p.line.start < line.start);
    if (earlier.length) opportunities++;
    if (earlier.length < other.length) ties.add(JSON.stringify([line.room, line.start]));
    const matches = earlier.flatMap(p => {
      const phrases = [...current.phrases].filter(phrase => p.phrases.has(phrase));
      return phrases.length ? [{ first: p.line, identical: p.normalized === current.normalized, phrases }] : [];
    });
    if (matches.length) rows.push({ next: line, matches });
    recent.set(line.room, [...prior, current]);
  }
  return { eligible, opportunities, simultaneous: ties.size, rows };
}

export function sharedCounts(lines: readonly ContextLine[]) {
  const { rows, ...counts } = crossSpeakerPhrases(lines);
  return { ...counts, hits: rows.length, identical: rows.filter(r => r.matches.some(m => m.identical)).length };
}

const before = (p: { t: number; seq?: number | undefined }, line: SpeechEvent) => p.t < line.t ||
  (p.t === line.t && p.seq !== undefined && line.seq !== undefined && p.seq < line.seq);

/** Verify the actual shared span before the next line. A cue does not
 * prove causation. A matching line without a cue still counts as shared. */
export function sharedEvidence(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const speech = trace.speech.filter(s => s.kind === "say");
  const seen = new Set<string>(), duplicate = new Set<string>();
  for (const s of speech) if (s.line) {
    if (seen.has(s.line)) duplicate.add(s.line);
    seen.add(s.line);
  }
  const lines = speech.filter(s => s.place && s.room && Number.isFinite(s.t)).map(s => ({
    s, room: JSON.stringify([s.place, s.room]), start: s.t, speaker: s.agent, text: s.text,
  })).sort((a, b) => a.start - b.start || (a.s.seq ?? 0) - (b.s.seq ?? 0));
  const { rows, ...counts } = crossSpeakerPhrases(lines);
  const evidence = rows.map(({ next: { s }, matches }) => {
    const sources = matches.map(({ first: { s: earlier }, identical, phrases }) => {
      const unique = earlier.line && !duplicate.has(earlier.line);
      const words = unique && phrases.some(phrase => heardPhrase(earlier, s.agent, phrase) === "whole");
      const cue = words ? prompts.rows.find(p => p.line === earlier.line && p.agent === s.agent &&
        p.status === "verified" && before(p, s)) : undefined;
      return { agent: earlier.agent, t: earlier.t, clock: earlier.clock, identical, shown: cue?.clock ?? null };
    });
    return { agent: s.agent, t: s.t, clock: s.clock, earlier: Math.min(...sources.map(p => p.t)), sources,
      identical: sources.some(p => p.identical), shown: sources.some(p => p.shown !== null) };
  });
  return { ...counts, unlocated: speech.length - lines.length, joined: sharedCounts(joinedContributions(lines)), rows: evidence };
}
