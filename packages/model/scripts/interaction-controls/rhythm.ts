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
  const { windows, dense, regular } = speechRhythm(plain, 1);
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
      if (new Set(gaps).size === 1 && seconds(last.start) > start) repeated++;
      if (last.start - first.start <= 6000) exact++;
      if (seconds(last.start) - start > 6) continue;
      clustered++;
      if (five.some((r, j) => five.slice(j + 1).some(b => r.speaker !== b.speaker && b.start < r.end))) overlap++;
    }
  }
  assert.deepEqual([windows, dense.length, regular.length], [cases, clustered, repeated]);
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
  return { id, source, windows, clustered, overlap, exact, repeated, everySecond: altered(1), everyThreeSeconds: altered(3) };
}

console.log(JSON.stringify({ development: corpora.development.map(measure), check: corpora.holdout.map(measure) }, null, 2));
