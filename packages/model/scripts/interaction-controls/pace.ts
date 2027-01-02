// One person's next start can be closer than a duration inferred from a
// transcript. Compare original milliseconds with two one-second observation
// grids. No text or speaker identifiers leave the process.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { chime, type Session, type Interval } from "./sources.ts";

function intervals(s: Session) {
  const next = new Map<string, Interval>();
  return s.intervals.toSorted((a, b) => b.start - a.start).flatMap(row => {
    const follow = next.get(row.speaker);
    next.set(row.speaker, row);
    if (!follow || !row.words || row.end <= row.start) return [];
    return [{ start: row.start, end: row.end, words: row.words, next: follow.start }];
  });
}

function measure(group: string, sessions: Session[]) {
  const pairs = sessions.flatMap(intervals);
  for (const [minimum, maximum] of [[1, 3], [4, 4], [5, 5], [6, 9], [10, Infinity], [5, Infinity]] as const) {
    const rows = pairs.filter(p => p.words >= minimum && p.words <= maximum);
    const times = rows.map(r => r.end - r.start).sort((a, b) => a - b);
    const observation = (grid: (t: number) => number, second: number) => ({
      completed: rows.filter(p => grid(p.end) - grid(p.start) <= second).length,
      anotherStart: rows.filter(p => grid(p.next) - grid(p.start) <= second).length,
      overlap: rows.filter(p => grid(p.next) < grid(p.end)).length,
    });
    const sampling = (phase: number) => observation(t => Math.floor((t + phase) / 1_000), 1);
    const raw = observation(t => t, 1_000);
    // Any gap at most a second apart stays close on both grids. A gap
    // of two seconds or more can never become a one-second neighbor.
    for (const sample of [sampling(0), sampling(500)]) {
      assert(sample.anotherStart >= raw.anotherStart && sample.anotherStart <= rows.filter(p => p.next - p.start < 2_000).length);
      assert(sample.completed >= raw.completed && sample.completed <= rows.filter(p => p.end - p.start < 2_000).length);
    }
    console.log(JSON.stringify({ group, sessions: sessions.length, minimum, maximum: Number.isFinite(maximum) ? maximum : null,
      n: rows.length, medianMs: times[Math.floor(times.length / 2)], raw, floor: sampling(0), shifted: sampling(500) }));
  }
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const located = chime(!!values.reserved);
const extra = chime(!!values.reserved, true);
measure("development", [...located.slice(0, 2), ...extra.slice(0, 8)]);
if (values.reserved) measure("check", [...located.slice(2), ...extra.slice(8)]);
