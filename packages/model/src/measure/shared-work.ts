import type { SpeechEvent } from "./behavior-types.ts";
import type { promptEvidence } from "./hearing-evidence.ts";
import { heardPhrase } from "./phrase-reuse.ts";
import type { ContextLine } from "./reply-pairs.ts";
import { workPhrases } from "./work-phrases.ts";

// Use an explicit singular future on each side to separate two personal
// offers from a shared suggestion. A second offer can be quite reasonable.
const personal = (s: string) => /^(?:ill|i will|im going to) /u.test(s);
type Phrases = ReturnType<typeof workPhrases>;
const singular = (phrases: Phrases, key: string) => phrases.get(key)?.filter(personal) ?? [];

function matching<T extends ContextLine>(lines: readonly T[]) {
  type Entry = { line: T; work: Phrases };
  const recent = new Map<string, Entry[]>(), rows = [];
  let last = -Infinity, eligible = 0, opportunities = 0;
  for (const line of lines) {
    if (!Number.isFinite(line.start) || line.start < last) throw Error("Expected chronological speech");
    last = line.start;
    if (!line.speaker || !line.room) continue;
    const work = workPhrases(line.text);
    if (!work.size) continue;
    eligible++;
    const active = (recent.get(line.room) ?? []).filter(e => line.start - e.line.start <= 300);
    recent.set(line.room, [...active, { line, work }]);
    const others = active.filter(e => e.line.start < line.start && e.line.speaker !== line.speaker);
    if (!others.length) continue;
    opportunities++;
    // One prior line per later turn. Select by matching action, before
    // asking whether both speakers used the singular or had heard it.
    const keys = [...work.keys()];
    const first = others.findLast(e => keys.some(k => e.work.has(k)));
    if (!first) continue;
    const shared = keys.filter(k => first.work.has(k));
    const offers = shared.filter(k => singular(first.work, k).length && singular(work, k).length);
    const words = offers.length ? offers.flatMap(k => singular(first.work, k)) : shared.flatMap(k => first.work.get(k) ?? []);
    const prior = active.some(e => e.line.start < line.start && e.line.speaker === line.speaker
      && offers.some(k => singular(e.work, k).length));
    rows.push({ first: first.line, line, personal: !!offers.length, words, prior });
  }
  return { rows, summary: { eligible, opportunities, matches: rows.length, personal: rows.filter(r => r.personal).length } };
}

export const sharedWorkCounts = (lines: readonly ContextLine[]) => matching(lines).summary;

/** Use distinct, located speech and the exact earlier phrase including
 * its subject. Access to a different job on that line is insufficient. */
export function sharedWorkEvidence(lines: readonly (ContextLine & { s: SpeechEvent })[],
  prompts: ReturnType<typeof promptEvidence>, duplicates: ReadonlySet<string>) {
  const id = (s: SpeechEvent) => s.line && !duplicates.has(s.line) ? s.line : null;
  const result = matching(lines);
  const rows = result.rows.map(({ first: { s: a }, line: { s: b }, personal, prior, words }) => {
    const source = id(a), line = id(b);
    const heard = !!source && words.some(w => heardPhrase(a, b.agent, w) === "whole");
    const shown = heard && prompts.rows.some(p => p.line === source && p.agent === b.agent && p.status === "verified"
      && (p.t < b.t || (p.t === b.t && b.seq !== undefined && p.seq !== undefined && p.seq < b.seq)));
    return { source, line, from: a.agent, agent: b.agent, earlier: a.t, t: b.t, personal, prior, heard, shown };
  });
  return { rows, summary: { ...result.summary, personalShown: rows.filter(r => r.personal && r.shown).length,
    alreadyOffered: rows.filter(r => r.personal && r.prior).length } };
}
