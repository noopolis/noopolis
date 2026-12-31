import type { SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { heardPhrase, joinedByPlace, phraseTokens } from "./phrase-reuse.ts";
import type { ContextLine } from "./reply-pairs.ts";

// Compare the four words following an English first-person future.
// They can introduce a prediction, shared plan, quote or joke. A new
// speaker using the phrase need not have taken over anybody's errand.
function futures(text: string) {
  const result = new Map<string, string[]>();
  const pattern = /\bi('ll|\s+will)\s+([^.!?;…\n]+)/gu;
  for (const match of text.toLowerCase().replaceAll("’", "'").matchAll(pattern)) {
    const words = phraseTokens(match[2] ?? "");
    if (words.length < 4) continue;
    const key = words.slice(0, 4).join(" ");
    const phrase = (match[1] === "'ll" ? "ill " : "i will ") + key;
    result.set(key, [...result.get(key) ?? [], phrase]);
  }
  return result;
}

function observed<T extends ContextLine>(lines: readonly T[]) {
  type Row = { line: T; future: ReturnType<typeof futures> };
  const recent = new Map<string, Row[]>(), rows = [];
  let last = -Infinity, eligible = 0, opportunities = 0;
  for (const line of lines) {
    if (!Number.isFinite(line.start) || line.start < last) throw Error("Expected chronological speech");
    last = line.start;
    if (!line.room || !line.speaker) continue;
    const future = futures(line.text);
    if (!future.size) continue;
    eligible++;
    const window = (recent.get(line.room) ?? []).filter(p => line.start - p.line.start <= 300);
    recent.set(line.room, [...window, { line, future }]);
    const prior = window.filter(p => p.line.start < line.start);
    const others = prior.filter(p => p.line.speaker !== line.speaker);
    if (!others.length) continue;
    opportunities++;
    const own = new Set(prior.filter(p => p.line.speaker === line.speaker).flatMap(p => [...p.future.keys()]));
    const matches = others.flatMap(p => {
      const keys = [...p.future.keys()].filter(k => future.has(k));
      return keys.length ? [{ line: p.line, fresh: keys.some(k => !own.has(k)), phrases: keys.flatMap(k => p.future.get(k) ?? []) }] : [];
    });
    if (matches.length) rows.push({ line, matches, fresh: matches.some(m => m.fresh) });
  }
  return { rows, summary: { eligible, opportunities, matches: rows.length, fresh: rows.filter(r => r.fresh).length } };
}

export const firstPersonCounts = (lines: readonly ContextLine[]) => observed(lines).summary;

/** Pool rooms by place for matching. A verified prompt and the entire
 * earlier span, including its subject, are needed to support exposure.
 * Keep the words themselves out of timeline labels and exported counts. */
export function firstPersonEvidence(speech: readonly SpeechEvent[], prompts: ReturnType<typeof promptEvidence>, duplicates: ReadonlySet<string>) {
  const lines = speech.filter(s => s.place && s.agent && Number.isFinite(s.t)).map(s => ({
    s, room: s.place, start: s.t, speaker: s.agent, text: s.text,
  })).sort((a, b) => a.start - b.start || (a.s.seq ?? 0) - (b.s.seq ?? 0));
  const result = observed(lines);
  const rows = result.rows.map(({ line: { s }, matches, fresh }) => {
    const sources = matches.map(({ line: { s: prior }, phrases, fresh }) => {
      const id = prior.line;
      const cue = id && !duplicates.has(id) ? prompts.rows.find(p => p.line === id && p.agent === s.agent
        && p.status === "verified" && (p.t < s.t || (p.t === s.t && p.seq !== undefined && s.seq !== undefined && p.seq < s.seq))) : undefined;
      const access = cue && phrases.some(v => heardPhrase(prior, s.agent, v) === "whole") ? "whole" : cue ? "incomplete" : "unverified";
      return { agent: prior.agent, t: prior.t, clock: prior.clock, shown: cue?.clock ?? null, access, fresh };
    });
    return { agent: s.agent, clock: s.clock, earlier: Math.min(...sources.map(i => i.t)), t: s.t, fresh, sources,
      whole: sources.some(p => p.access === "whole"), freshShown: sources.some(p => p.fresh && p.access === "whole") };
  });
  return { rows, summary: { ...result.summary, unlocated: speech.length - lines.length, whole: rows.filter(r => r.whole).length,
    freshShown: rows.filter(r => r.freshShown).length, joined: firstPersonCounts(joinedByPlace(lines)) } };
}
