import { speechPlaces } from "./speech-places.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import type { ContextLine } from "./reply-pairs.ts";

// Mark calls on literal lists as pure so the walking worker can omit the evaluator's vocabulary.
export const wordSet = (words: string): ReadonlySet<string> => new Set(words.split(" "));

export const phraseTokens = (s: string) => s.normalize("NFC").toLowerCase().replace(/[’']/gu, "").match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
const contains = (text: string, phrase: string) => (" " + phraseTokens(text).join(" ") + " ").includes(" " + phrase + " ");

/** One hit per later utterance, even when a longer passage recurs. Choose
 * the most recent whole-line match if possible, otherwise the latest
 * six-word match. A change of room need not end a conversation. */
export function phraseReuse<T extends ContextLine>(lines: readonly T[], onOpportunity?: (line: T) => void) {
  const index = new Map<string, T>();
  const exact = new Map<string, T>();
  const rows: { first: T; next: T; phrase: string; identical: boolean }[] = [];
  const recent = new Map<string, number>();
  let eligible = 0, opportunities = 0, spans = 0, last = -Infinity;
  for (const next of lines) {
    if (!Number.isFinite(next.start) || next.start < last) throw Error("Expected chronological speech");
    last = next.start;
    const words = phraseTokens(next.text);
    if (words.length < 6 || !next.speaker) continue;
    eligible++;
    if (next.start - (recent.get(next.speaker) ?? -Infinity) <= 300) {
      opportunities++;
      onOpportunity?.(next);
      spans += words.length - 5;
    }
    recent.set(next.speaker, next.start);
    const full = JSON.stringify([next.speaker, words]);
    const copy = exact.get(full);
    const pieces = [];
    let hit;
    for (let i = 5; i < words.length; i++) {
      const phrase = words.slice(i - 5, i + 1).join(" ");
      const key = JSON.stringify([next.speaker, phrase]);
      pieces.push(key);
      const candidate = index.get(key);
      if (candidate && next.start - candidate.start <= 300 && (!hit || hit.first.start < candidate.start))
        hit = { first: candidate, next, phrase, identical: false };
    }
    if (copy && next.start - copy.start <= 300) {
      rows.push({ first: copy, next, phrase: words.slice(0, 6).join(" "), identical: true });
    } else if (hit) rows.push(hit);
    exact.set(full, next);
    for (const key of pieces) index.set(key, next);
  }
  return { eligible, opportunities, spans, rows };
}

/** Sensitivity to transcription boundaries, following the same rule as
 * turnProfile. A joined phrase is never used to infer what anyone heard. */
export function joinedContributions(lines: readonly ContextLine[]) {
  const prior = new Map<string, ContextLine & { last: number }>(), joined: ContextLine[] = [];
  for (const row of lines) {
    const previous = prior.get(row.room);
    if (previous && previous.speaker === row.speaker && row.start >= previous.last && row.start - previous.last <= 6) {
      previous.text += " " + row.text;
      previous.last = row.start;
    } else {
      const entry = { ...row, last: row.start };
      prior.set(row.room, entry);
      joined.push(entry);
    }
  }
  return joined;
}

/** Join only within a known room, then pool each place for comparison.
 * A missing room cannot justify splicing two fragments together. */
export function joinedByPlace(lines: readonly (ContextLine & { s: SpeechEvent })[]) {
  const channels = new Map<string, string>();
  const fragments = lines.map(({ s, start, speaker, text }, i) => {
    const room = JSON.stringify([s.place, s.room || i]);
    channels.set(room, s.place);
    return { start, speaker, text, room };
  });
  return joinedContributions(fragments).map(l => ({ ...l, room: channels.get(l.room) ?? "" }));
}

export function joinedPhraseProfile(lines: readonly ContextLine[]) {
  const joined = joinedContributions(lines);
  const { eligible, opportunities, rows } = phraseReuse(joined);
  return { lines: joined.length, eligible, opportunities, hits: rows.length, identical: rows.filter(r => r.identical).length };
}

// A fragment may contain all six words. An ellipsis in a partial
// receipt is a hole. Never concatenate across it to infer recognition.
export function heardPhrase(s: SpeechEvent, id: string, phrase: string) {
  const band = s.heardBy?.[id];
  const r = s.receipts?.[id];
  if (!s.heardBy || r?.invalid || band === "pending" || band === "unknown") return "unknown";
  if (band === "clear") return "whole";
  if (band !== "partial") return "no words";
  if (!r?.words) return "unknown";
  return r.words.split(/\.{2,}|…/u).some(part => contains(part, phrase)) ? "whole" : "fragment";
}

const before = (a: { t: number; seq?: number | undefined }, b: SpeechEvent) => a.t < b.t ||
  (a.t === b.t && a.seq !== undefined && b.seq !== undefined && a.seq < b.seq);

/** Trace the listeners through a repeat. An intervening contribution
 * can be a clarification request, disagreement or unrelated remark. */
export function repeatedPhrases(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const speech = trace.speech.filter(s => s.kind === "say").map(s => ({ ...s, speaker: s.agent, start: s.t }));
  const seen = new Set<string>(), duplicates = new Set<string>();
  for (const s of speech) if (s.line) {
    if (seen.has(s.line)) duplicates.add(s.line);
    seen.add(s.line);
  }
  const chronology = speech.filter(r => Number.isFinite(r.t)).sort((a, b) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0));
  const possible = new Set<SpeechEvent>();
  const reuse = phraseReuse(chronology, line => possible.add(line));
  const locations = speechPlaces(trace, speech, possible, new Set(reuse.rows.map(r => r.next)));
  const rows = reuse.rows.map(({ first, next, phrase, identical }) => {
    const source = (s: SpeechEvent) => s.line && !duplicates.has(s.line) ? s.line : null;
    const shown = (s: SpeechEvent, id: string) => {
      const key = source(s);
      if (!key || s.receipts?.[id]?.invalid) return;
      return prompts.rows.find(p => p.line === key && p.agent === id && p.status === "verified" && before(p, next));
    };
    const ids = new Set([...Object.keys(first.heardBy ?? {}), ...Object.keys(next.heardBy ?? {}), first.to, next.to]);
    const audience = [...ids].flatMap(id => {
      if (!id || id === first.agent) return [];
      const initial = source(first) ? heardPhrase(first, id, phrase) : "unknown";
      const later = source(next) ? heardPhrase(next, id, phrase) : "unknown";
      const cue = shown(first, id);
      const reply = cue && chronology.find(r => r.agent === id && before(cue, r) && before(r, next) && shown(r, first.agent));
      return [{ id, initial, later, shown: cue?.clock ?? null, returned: reply?.clock ?? null,
        earlierTarget: first.to === id || !!first.called?.includes(id), laterTarget: next.to === id || !!next.called?.includes(id) }];
    });
    return { agent: next.agent, clock: next.clock, earlier: first.t, t: next.t, afterSec: next.t - first.t, identical,
      first: first.clock, source: source(first), line: source(next), audience };
  });
  const joined = joinedPhraseProfile(chronology.map(s => ({ ...s, room: JSON.stringify([s.place, s.room]) })));
  return { lines: speech.length, joined, locations, missingTime: speech.length - chronology.length, eligible: reuse.eligible,
    opportunities: reuse.opportunities, spans: reuse.spans, rows };
}

export function phraseParts<T extends ContextLine>(line: T) {
  const tokens = phraseTokens(line.text);
  const phrases = new Set<string>();
  for (let i = 5; i < tokens.length; i++) phrases.add(tokens.slice(i - 5, i + 1).join(" "));
  return { line, phrases, normalized: tokens.join(" ") };
}
