// Use original millisecond intervals to check overlap. Never subtract a rounded
// onset from an unrounded end, or present clipping artifacts as human behavior.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { sessions, type Session } from "./sources.ts";
import { speechRhythm } from "../../src/measure/speech-rhythm.ts";

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const corpora = sessions(Boolean(values.reserved));
const seconds = (ms: number) => Math.floor(ms / 1000);
function measure({ id, source, intervals }: Session) {
  const rows = intervals.toSorted((a, b) => a.start - b.start);
  const plain = rows.map(r => ({ start: seconds(r.start), room: r.room, speaker: r.speaker }));
  const timed = plain.map((r, i) => ({ ...r, end: seconds(rows[i]?.end ?? NaN) }));
  const { windows, dense, regular, measured } = speechRhythm(timed, 1);
  const boundaries = { alternating: 0, known: 0, oneSecondOrMore: 0, nonOverlapping: 0,
    aligned: 0, withOverlap: 0, allExact: 0, allNonzero: 0, originalNonOverlapping: 0, oneFullSecond: 0 };
  let overlap = 0, cases = 0, clustered = 0, repeated = 0, exact = 0;
  for (const room of new Set(rows.map(r => r.room))) {
    const channel = rows.filter(r => r.room === room);
    for (let i = 4; i < channel.length; i++) {
      const five = channel.slice(i - 4, i + 1);
      if (new Set(five.map(r => r.speaker)).size < 2) continue;
      const first = five[0], last = five[4];
      assert(first && last);
      const start = seconds(first.start);
      const gaps = five.slice(1).map((r, j) => seconds(r.start) - seconds(five[j]?.start ?? NaN));
      if (gaps.some(g => g > 30)) continue;
      cases++;
      if (first.speaker !== five[1]?.speaker && five.every((r, j) => r.speaker === five[j % 2]?.speaker)) {
        boundaries.alternating++;
        const four = five.slice(0, 4);
        if (four.every(r => seconds(r.end) >= seconds(r.start))) {
          boundaries.known++;
          if (four.every(r => seconds(r.end) > seconds(r.start))) {
            boundaries.oneSecondOrMore++;
            const deltas = four.map((r, j) => seconds(five[j + 1]?.start ?? NaN) - seconds(r.end));
            const original = four.map((r, j) => (five[j + 1]?.start ?? NaN) - r.end);
            if (Math.min(...original) >= 0) {
              boundaries.originalNonOverlapping++;
              if (Math.max(...original) >= 1000) boundaries.oneFullSecond++;
            }
            if (Math.min(...deltas) >= 0) boundaries.nonOverlapping++;
            if (deltas.every(v => v === 0)) {
              boundaries.aligned++;
              if (Math.min(...original) < 0) boundaries.withOverlap++;
              if (original.every(v => v === 0)) boundaries.allExact++;
              if (original.every(v => v !== 0)) boundaries.allNonzero++;
            }
          }
        }
      }
      if (new Set(gaps).size === 1 && seconds(last.start) > start) repeated++;
      if (last.start - first.start <= 6000) exact++;
      if (seconds(last.start) - start > 6) continue;
      clustered++;
      if (five.some((r, j) => five.slice(j + 1).some(b => r.speaker !== b.speaker && b.start < r.end))) overlap++;
    }
  }
  assert.deepEqual([windows, dense.length, regular.length], [cases, clustered, repeated]);
  for (const field of ["alternating", "known", "oneSecondOrMore", "nonOverlapping"] as const)
    assert.equal(measured[field], boundaries[field]);
  assert.equal(measured.aligned.length, boundaries.aligned);
  const altered = (gap: number) => {
    const counts = new Map<string, number>();
    const result = speechRhythm(plain.map(r => {
      const i = counts.get(r.room) ?? 0;
      counts.set(r.room, i + 1);
      return { ...r, start: gap * i };
    }), 1);
    assert(result.windows > 0 && result.regular.length === result.windows);
    assert.equal(result.dense.length, gap === 1 ? result.windows : 0);
    return result.windows;
  };
  // Preserve starts, voices and rooms. One full tick of overlap on each
  // transition must eliminate every boundary match.
  const ends = timed.map(r => ({ ...r }));
  const nextAt = new Map<string, number>();
  for (const row of ends.slice().reverse()) {
    row.end = nextAt.get(row.room) ?? row.end;
    nextAt.set(row.room, row.start);
  }
  const forced = speechRhythm(ends, 1).measured;
  assert.equal(forced.aligned.length, forced.oneSecondOrMore);
  assert.equal(speechRhythm(ends.map(r => ({ ...r, end: r.end + 1 })), 1).measured.aligned.length, 0);
  return { id, source, windows, boundaries, forced: forced.aligned.length, clustered, overlap, exact, repeated, everySecond: altered(1), everyThreeSeconds: altered(3) };
}

console.log(JSON.stringify({ development: corpora.development.map(measure), check: corpora.holdout.map(measure) }, null, 2));
