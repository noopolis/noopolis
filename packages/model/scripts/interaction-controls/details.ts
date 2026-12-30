// Aggregate diagnostics only. No human words, speaker labels or individual pairs leave memory.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { chime } from "./sources.ts";
import type { ContextLine } from "../../src/measure/reply-pairs.ts";
import { spokenDetails, DETAIL_MIN_SEC, DETAIL_MAX_SEC } from "../../src/measure/spoken-details.ts";

function index(id: string, lines: readonly ContextLine[]) {
  const occurrences = new Map<string, number[]>();
  for (const [i, line] of lines.entries()) {
    for (const phrase of spokenDetails(line.text)) {
      const rows = occurrences.get(phrase) ?? [];
      rows.push(i);
      occurrences.set(phrase, rows);
    }
  }
  return { id, lines, occurrences };
}
type Dinner = ReturnType<typeof index>;

const counts = () => ({ matched: 0, sameOnly: 0, otherOnly: 0, both: 0, neither: 0 });
function compare(a: Dinner, b: Dinner, reference: readonly Dinner[]) {
  // CHiME has timestamps and speakers. There is no guarantee of addressee or hearing.
  const speakers = new Set(a.lines.map(l => l.speaker));
  assert(a.id !== b.id && b.lines.every(l => !speakers.has(l.speaker)));
  assert(reference.length === 8 && reference.every(d => d !== a && d !== b));
  const result = { first: a.occurrences.size, noWindow: 0, tooShort: 0, ...counts(), seenElsewhere: counts(), unseenElsewhere: counts() };
  for (const [phrase, rows] of a.occurrences) {
    const first = rows[0];
    assert(first !== undefined);
    const source = a.lines[first];
    assert(source);
    const start = source.start + DETAIL_MIN_SEC, end = source.start + DETAIL_MAX_SEC;
    let n = 0;
    for (let j = first + 1; j < a.lines.length; j++) {
      const later = a.lines[j];
      if (!later || later.start > end) break;
      if (later.start >= start && later.speaker !== source.speaker) n++;
    }
    if (!n) { result.noWindow++; continue; }
    if (n > b.lines.length) { result.tooShort++; continue; }
    // Pick an equally long run of utterances in another recording at comparable progress.
    // Clip the start on the right to keep the number of opportunities identical.
    const from = Math.min(b.lines.length - n, Math.floor(first / a.lines.length * b.lines.length));
    const same = rows.some(i => {
      const candidate = a.lines[i];
      return candidate && candidate.start >= start && candidate.start <= end && candidate.speaker !== source.speaker;
    });
    const other = b.occurrences.get(phrase)?.some(j => j >= from && j < from + n);
    // Reference excludes BOTH sessions so even the foreign hit itself cannot change groups.
    const group = reference.some(d => d.occurrences.has(phrase)) ? result.seenElsewhere : result.unseenElsewhere;
    const where = same ? (other ? "both" : "sameOnly") : (other ? "otherOnly" : "neither");
    for (const counts of [result, group]) {
      counts.matched++;
      counts[where]++;
    }
  }
  assert.equal(result.first, result.matched + result.noWindow + result.tooShort);
  assert.equal(result.matched, result.sameOnly + result.otherOnly + result.both + result.neither);
  return { id: a.id, control: b.id, ...result };
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const comparisons: { development: boolean; dinner: Dinner; next: Dinner }[] = [];
for (const additional of [false, true]) {
  const dinners: Dinner[] = [];
  chime(Boolean(values.reserved), additional, (id, lines) => dinners.push(index(id, lines)));
  const size = additional ? 8 : 2;
  assert.equal(dinners.length, size * (values.reserved ? 2 : 1));
  for (const [i, dinner] of dinners.entries()) {
    const next = dinners[i - i % size + (i + 1) % size];
    assert(next);
    comparisons.push({ development: i < size, dinner, next });
  }
}
const results = comparisons.map(({development, dinner, next}) => {
  const reference = comparisons.filter(c => c.development === development && c.dinner !== dinner && c.dinner !== next);
  return { development, ...compare(dinner, next, reference.map(r => r.dinner)) };
});
console.log(JSON.stringify({ source: "CHiME-6", min: DETAIL_MIN_SEC, max: DETAIL_MAX_SEC, results }, null, 2));
