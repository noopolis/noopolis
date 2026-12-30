// Aggregate timing only. Real segment ends stand in for the first possible
// display of the final word. No listener, answer or pace cap is inferred.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { minimumPace } from "../../src/measure/word-access.ts";
import { chime, type Session } from "./sources.ts";

function control(s: Session, phaseMs: number) {
  const floor = (ms: number) => Math.floor((ms + phaseMs) / 1000);
  const rows = s.intervals.flatMap(i => {
    if (!i.words || i.end <= i.start) return [];
    const elapsed = floor(i.end) - floor(i.start);
    const observed = minimumPace(i.words, elapsed, 1);
    const oneSecond = minimumPace(i.words, Math.min(1, elapsed), 1);
    const delayed = minimumPace(i.words, elapsed + 2, 1);
    assert(observed && oneSecond && delayed);
    assert(observed <= i.words * 60_000 / (i.end - i.start) + 1e-9);
    assert(oneSecond >= observed && observed > delayed);
    return [{ words: i.words, elapsed, observed, oneSecond, delayed }];
  });
  return [240, 300, 360].map(wpm => {
    // A one-second display cannot cross the threshold if the speaker
    // could deliver this many words in two seconds at the stated pace.
    const moved = rows.filter(r => r.elapsed > 1 && r.observed <= wpm);
    const detectable = moved.filter(r => r.words > wpm / 30);
    const hits = moved.filter(r => r.oneSecond > wpm);
    assert.equal(detectable.length, hits.length);
    return { wpm, n: rows.length, flagged: rows.filter(r => r.observed > wpm).length,
      moved: moved.length, detected: hits.length, afterDelay: rows.filter(r => r.delayed > wpm).length };
  });
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const located = chime(!!values.reserved), rest = chime(!!values.reserved, true);
const samples = [["development", [...located.slice(0, 2), ...rest.slice(0, 8)]],
  ["check", [...located.slice(2), ...rest.slice(8)]]] as const;
for (const [sample, sessions] of samples) if (sessions.length) {
  for (const phaseMs of [0, 500]) {
    const perSession = sessions.map(s => control(s, phaseMs));
    for (const wpm of [240, 300, 360]) {
      const rows = perSession.flat().filter(r => r.wpm === wpm);
      const sum = (k: keyof typeof rows[number]) => rows.reduce((n, r) => n + r[k], 0);
      console.log(JSON.stringify({ sample, phaseMs, wpm, sessions: rows.length, segments: sum("n"), flagged: sum("flagged"),
        maxShare: Math.max(...rows.map(r => r.flagged / r.n)), moved: sum("moved"), detected: sum("detected"), afterDelay: sum("afterDelay") }));
    }
  }
}
