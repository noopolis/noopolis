import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";

const tokens = (text: string) => text.match(/\S+/gu) ?? [];
const lexical = (word: string) => /[\p{L}\p{N}]/u.test(word);

/** Match exact receipt tokens as an ordered subsequence. Loss can collapse
 * many words to one ellipsis. A source token is certain only when the
 * entire receipt cannot be aligned without it. Do not give a repeated name
 * to a particular clause when it could have come from another one. */
function alignment(source: readonly string[], saved: readonly string[]) {
  const prefix: number[] = [], positions = new Map<string, number[]>();
  let count = 0;
  for (const word of source) {
    prefix.push(count);
    if (word === saved[count]) count++;
  }
  if (count !== saved.length) return;
  for (const [i, word] of saved.entries()) {
    const list = positions.get(word) ?? [];
    list.push(i);
    positions.set(word, list);
  }
  const possible = new Set<number>(), certain = new Set<number>();
  let after = saved.length;
  for (let i = source.length - 1; i >= 0; i--) {
    const word = source[i], before = prefix[i];
    if (!word || before === undefined) continue;
    if (before < after) certain.add(i);
    // The suffix can account for words at and after 'after'. The prefix
    // accounts for words before 'before'. Test the remaining range.
    const locations = positions.get(word);
    // 'before' only decreases on this reverse walk. Discard later
    // occurrences permanently to keep long runs of repeated words linear.
    if (locations) {
      while ((locations.at(-1) ?? -1) > before) locations.pop();
      if (locations.length && (locations.at(-1) ?? -1) >= after - 1) possible.add(i);
    }
    if (word === saved[after - 1]) after--;
  }
  return { possible, certain };
}

/** A marked clause runs from the previous sentence boundary or opening
 * question mark to its closing question mark. Whitespace tokens preserve
 * the acoustic mask. This cannot establish comprehension or intent. */
export function questionParts(text: string, received: string, limit?: number) {
  const source = tokens(text), saved = tokens(received).filter(w => w !== "..." && w !== "…");
  const match = alignment(source.slice(0, limit), saved);
  if (!match || !saved.some(lexical)) return [];
  const out = [];
  let from = 0;
  for (const [i, word] of source.entries()) {
    if (word.includes("¿")) from = i;
    if (/[?？]/u.test(word)) {
      const words = source.slice(from, i + 1).flatMap((s, j) => lexical(s) ? [j + from] : []);
      if (words.length) {
        const certain = words.filter(j => match.certain.has(j)), possible = words.filter(j => match.possible.has(j));
        const access = certain.length === words.length ? "whole" : !possible.length ? "absent"
          : certain.length !== possible.length ? "ambiguous" : "fragment";
        out.push({ part: out.length + 1, words: words.length, certain: certain.length, possible: possible.length,
          marker: match.certain.has(i) ? "present" : match.possible.has(i) ? "ambiguous" : "absent", access });
      }
    }
    if (/[.!?？。！][”"'’»)\]]*$/u.test(word)) from = i + 1;
  }
  return out;
}

/** Keep direct calls and bystanders separate. A verified partial cue can
 * have all the words of the question, some of them or none at all. */
export function questionAccess(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const index = new Map<string, SpeechEvent | null>();
  for (const s of trace.speech) if (s.kind === "say" && s.line) index.set(s.line, index.has(s.line) ? null : s);
  const seen = new Set<string>();
  const rows: (ReturnType<typeof questionParts>[number] & { agent: string; listener: string; line: string;
    earlier: number; t: number; clock: string; shown: string; partial: boolean; directed: boolean })[] = [];
  let withoutParts = 0;
  for (const p of prompts.rows) {
    const s = index.get(p.line), key = JSON.stringify([p.line, p.agent]);
    if (p.status !== "verified" || !s || s.agent === p.agent || !/[?¿？]/u.test(s.text) ||
      p.t < s.t || (p.t === s.t && (p.seq ?? 0) <= (s.seq ?? Infinity)) || seen.has(key)) continue;
    const band = s.heardBy?.[p.agent], receipt = s.receipts?.[p.agent];
    const caught = band === "clear" ? s.text : band === "partial" ? receipt?.words : undefined;
    if (!caught || receipt?.invalid) continue;
    seen.add(key);
    const cut = receipt?.interruptedAfterSec, limit = cut && s.estimatedSpeechSec
      ? Math.floor(tokens(s.text).length * cut / s.estimatedSpeechSec) : undefined;
    const parts = questionParts(s.text, caught, limit);
    if (!parts.length) withoutParts++;
    for (const part of parts) rows.push({ ...part, agent: s.agent, listener: p.agent, line: p.line,
      earlier: s.t, t: p.t, clock: s.clock, shown: p.clock, partial: band === "partial",
      directed: s.to === p.agent || !!s.called?.includes(p.agent) });
  }
  const counts = (directed: boolean) => {
    const all = rows.filter(r => r.directed === directed), partial = all.filter(r => r.partial);
    return { presented: all.length, partial: partial.length, whole: partial.filter(r => r.access === "whole").length,
      fragment: partial.filter(r => r.access === "fragment").length, absent: partial.filter(r => r.access === "absent").length,
      ambiguous: partial.filter(r => r.access === "ambiguous").length, noMarker: partial.filter(r => r.marker === "absent").length };
  };
  return { rows, summary: { lineListeners: seen.size, withoutParts, directed: counts(true), others: counts(false) } };
}
