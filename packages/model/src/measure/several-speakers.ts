import type { SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { heardPhrase, joinedContributions, phraseParts } from "./phrase-reuse.ts";
import type { ContextLine } from "./reply-pairs.ts";

/** One result per later line. Keep all qualifying phrases for receipt
 * checks. Report the largest number of voices sharing one phrase, never
 * the union across different phrases. Prior voices can be simultaneous. */
export function severalSpeakers<T extends ContextLine>(lines: readonly T[]) {
  type Entry = ReturnType<typeof phraseParts<T>>;
  const recent = new Map<string, Entry[]>(), rows = [];
  let eligible = 0, opportunities = 0, last = -Infinity;
  for (const next of lines) {
    if (!Number.isFinite(next.start) || next.start < last) throw Error("Expected chronological speech");
    last = next.start;
    const current = phraseParts(next);
    if (!next.speaker || !next.room || !current.phrases.size) continue;
    eligible++;
    const prior = (recent.get(next.room) ?? []).filter(p => next.start - p.line.start <= 300);
    recent.set(next.room, [...prior, current]);
    const others = prior.filter(p => p.line.start < next.start && p.line.speaker !== next.speaker);
    if (new Set(others.map(p => p.line.speaker)).size < 2) continue;
    opportunities++;
    let shared = 1;
    const phrases: string[] = [];
    for (const phrase of current.phrases) {
      const n = new Set(others.filter(p => p.phrases.has(phrase)).map(p => p.line.speaker)).size;
      if (n >= 2) phrases.push(phrase);
      shared = Math.max(shared, n);
    }
    if (!phrases.length) continue;
    const sources = others.filter(p => phrases.some(phrase => p.phrases.has(phrase)));
    const identical = new Set(sources.filter(p => p.normalized === current.normalized).map(p => p.line.speaker)).size >= 2;
    rows.push({ next, sources, phrases, normalized: current.normalized, voices: shared + 1, identical });
  }
  return { eligible, opportunities, rows };
}

export function severalCounts(lines: readonly ContextLine[]) {
  const { rows, ...counts } = severalSpeakers(lines);
  return { ...counts, hits: rows.length, identical: rows.filter(r => r.identical).length };
}

/** Pool rooms within a place, never splice utterances across rooms. A
 * verified earlier cue supports access only to that particular phrase. */
export function severalEvidence(speech: readonly SpeechEvent[], cues: ReturnType<typeof promptEvidence>, duplicate: ReadonlySet<string>) {
  const lines = speech.filter(s => s.place && s.agent && Number.isFinite(s.t)).map(s => ({
    s, room: s.place, start: s.t, speaker: s.agent, text: s.text,
  })).sort((a, b) => a.start - b.start || (a.s.seq ?? 0) - (b.s.seq ?? 0));
  const result = severalSpeakers(lines);
  const rows = result.rows.map(({ next: { s }, sources, phrases, normalized, voices, identical }) => {
    const access = new Set<string>(), whole = new Set<string>();
    for (const source of sources) {
      const prior = source.line.s;
      if (!prior.line || duplicate.has(prior.line) ||
        !phrases.some(p => source.phrases.has(p) && heardPhrase(prior, s.agent, p) === "whole")) continue;
      if (cues.rows.some(p => p.status === "verified" && p.line === prior.line && p.agent === s.agent &&
        (p.t < s.t || (p.t === s.t && p.seq !== undefined && s.seq !== undefined && p.seq < s.seq)))) {
        access.add(prior.agent);
        if (source.normalized === normalized && prior.heardBy?.[s.agent] === "clear") whole.add(prior.agent);
      }
    }
    return { agent: s.agent, clock: s.clock, earlier: Math.min(...sources.map(p => p.line.start)), t: s.t,
      voices, identical, access: [...access], whole: [...whole] };
  });
  const channels = new Map<string, string>();
  const fragments = lines.map(({ s, start, speaker, text }, i) => {
    const room = JSON.stringify([s.place, s.room || i]);
    channels.set(room, s.place);
    return { start, speaker, text, room };
  });
  const joined = severalCounts(joinedContributions(fragments).map(l => ({ ...l, room: channels.get(l.room) ?? "" })));
  return { summary: { eligible: result.eligible, unlocated: speech.length - lines.length, opportunities: result.opportunities,
    hits: rows.length, identical: rows.filter(r => r.identical).length, shown: rows.filter(r => r.access.length).length,
    clearMatch: rows.filter(r => r.whole.length).length, joined }, rows };
}
