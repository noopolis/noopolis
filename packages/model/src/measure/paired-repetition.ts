import { futureSequences } from "./future-sequences.ts";
import type { BehaviorTrace, SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import type { ContextLine } from "./reply-pairs.ts";
import { joinedContributions, phraseTokens } from "./phrase-reuse.ts";

function chunks(words: string[]) {
  return new Set(words.slice(3).map((_, i) => words.slice(i, i + 4).join(" ")));
}
const overlap = (a: Set<string>, b: Set<string>) => {
  for (const chunk of a) if (b.has(chunk)) return true;
  return false;
};

/** Two adjacent turns from A then B recur in the same room and order.
 * Each speaker reuses four or more consecutive words from their own line.
 * A familiar greeting, repair or routine instruction can do this too.
 * Count at most one earlier match per later pair. No semantic judgments. */
export function pairedRepetition<T extends ContextLine>(lines: readonly T[]) {
  type Point = { line: T; pieces: Set<string>; normalized: string; since: number | null };
  type Pair = { first: Point; second: Point };
  const last = new Map<string, Point>(), history = new Map<string, Pair[]>();
  const rows: { first: T; second: T; again: T; reply: T; gap: number | null; exact: boolean }[] = [];
  let time = -Infinity, changes = 0, eligible = 0, opportunities = 0, afterMinute = 0;
  for (const line of lines) {
    if (!Number.isFinite(line.start) || line.start < time) throw Error("Expected chronological speech");
    time = line.start;
    const first = last.get(line.room);
    const words = phraseTokens(line.text);
    const second = { line, pieces: chunks(words), normalized: words.join(" "), since: first ? time - first.line.start : null };
    last.set(line.room, second);
    if (!first || !line.speaker || !first.line.speaker || first.line.speaker === line.speaker || time - first.line.start > 30) continue;
    changes++;
    if (!first.pieces.size || !second.pieces.size) continue;
    eligible++;
    const key = JSON.stringify([line.room, first.line.speaker, line.speaker]);
    const earlier = (history.get(key) ?? []).filter(r => first.line.start - r.first.line.start <= 300);
    if (earlier.length) {
      opportunities++;
      if ((first.since ?? 0) >= 60) afterMinute++;
    }
    const same = (row: Pair) => row.first.normalized === first.normalized && row.second.normalized === second.normalized;
    const hit = earlier.findLast(same) ?? earlier.findLast(r => overlap(r.first.pieces, first.pieces) && overlap(r.second.pieces, second.pieces));
    if (hit) rows.push({ first: hit.first.line, second: hit.second.line, again: first.line, reply: line, gap: first.since, exact: same(hit) });
    earlier.push({ first, second });
    history.set(key, earlier);
  }
  return { changes, eligible, opportunities, afterMinute, rows };
}

export function pairCounts(lines: readonly ContextLine[]) {
  const { rows, ...rest } = pairedRepetition(lines);
  return { ...rest, hits: rows.length, exact: rows.filter(r => r.exact).length, afterMinuteHits: rows.filter(r => (r.gap ?? 0) >= 60).length };
}

/** Real transcripts show local sequence. Only simulations with receipts and
 * prompt evidence can verify three possible handoffs of information. */
export function pairedEvidence(trace: BehaviorTrace, prompts: ReturnType<typeof promptEvidence>) {
  const speech = trace.speech.filter(s => s.kind === "say");
  const ids = new Set<string>(), duplicates = new Set<string>();
  for (const s of speech) if (s.line) {
    if (ids.has(s.line)) duplicates.add(s.line);
    ids.add(s.line);
  }
  const lines = speech.filter(s => s.place && s.room && Number.isFinite(s.t))
    .map(s => ({ s, speaker: s.agent, text: s.text, start: s.t, room: JSON.stringify([s.place, s.room]) }))
    .sort((a, b) => a.start - b.start || (a.s.seq ?? 0) - (b.s.seq ?? 0));
  const { rows, ...counts } = pairedRepetition(lines);
  const shown = (from: SpeechEvent, to: SpeechEvent) => {
    if (!from.line || duplicates.has(from.line) || from.heardBy?.[to.agent] !== "clear" || from.receipts?.[to.agent]?.invalid) return null;
    return prompts.rows.find(r => r.status === "verified" && r.line === from.line && r.agent === to.agent &&
      (r.t < to.t || (r.t === to.t && to.seq !== undefined && r.seq !== undefined && r.seq < to.seq)))?.clock ?? null;
  };
  const repeatedPairs = { ...counts, lines: lines.length, unlocated: speech.length - lines.length, joined: pairCounts(joinedContributions(lines)),
    rows: rows.map(({ first: { s: a }, second: { s: b }, again: { s: c }, reply: { s: d }, gap, exact }) => {
      const cues = [shown(a, b), shown(b, c), shown(c, d)];
      return { earlier: a.t, t: c.t, agent: a.agent, other: b.agent, first: a.clock, second: b.clock, clock: c.clock, reply: d.clock,
        gap, exact, cues, allShown: cues.every(v => v !== null) };
    }) };
  return { repeatedPairs, futureSequences: futureSequences(trace, lines, shown) };
}
