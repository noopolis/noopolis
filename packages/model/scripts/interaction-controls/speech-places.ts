// Retain totals only. Places are assigned for these controls. They have
// no relation to the actual choreography or households of the speakers.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { buildBehaviorTrace } from "../../src/measure/behavior-trace.ts";
import { promptEvidence } from "../../src/measure/hearing-evidence.ts";
import { phraseTokens, repeatedPhrases } from "../../src/measure/phrase-reuse.ts";
import type { ContextLine } from "../../src/measure/reply-pairs.ts";
import { chime } from "./sources.ts";

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const count = () => ({ dinners: 0, windows: 0, sparse: 0, tested: 0, starts: 0, eligible: 0, recovered: 0,
  single: 0, mixed: 0, missing: 0 });
const results = { development: count(), check: count() };

function check(lines: readonly ContextLine[], counts: ReturnType<typeof count>) {
  const start = lines[0]?.start ?? 0;
  const windows = Math.floor(((lines.at(-1)?.start ?? start) - start) / 60);
  counts.dinners++;
  counts.windows += windows;
  const minutes = Array.from({ length: windows }, (): ContextLine[] => []);
  for (const line of lines) minutes[Math.floor((line.start - start) / 60)]?.push(line);
  for (const data of minutes) {
    if (data.length < 2) { counts.sparse++; continue; }
    counts.tested++;
    const original = data.map((line, i) => ({ kind: "say", place: "a", room: "room" + i % 2,
      agent: line.speaker, text: line.text, tick: (line.start - start) % 60 }));
    const copy = original.map(e => ({ ...e, place: "b", tick: e.tick + 60 }));
    const trace = buildBehaviorTrace({ durationSec: 120, simSecondsPerTick: 1, worldEvents: [
      { tick: 0, kind: "arrive", agent: "control", place: "c" }, ...original,
      { tick: 59, kind: "post", agent: "control", place: "c", text: "a post" }, ...copy,
    ] });
    const cues = promptEvidence(trace);
    const report = () => repeatedPhrases(trace, cues).locations;
    const expected = original.filter(e => phraseTokens(e.text).length >= 6).length;
    const single = report();
    assert.equal(single.summary.placed, 2 * data.length);
    assert.equal(single.summary.single, 2);
    const next = single.minutes[1]?.[0];
    assert(next);
    assert.equal(next.place, "b");
    assert.equal(next.hits, expected);
    assert.equal(next.opportunities, expected);
    counts.single++;
    counts.starts += data.length;
    counts.eligible += expected;
    counts.recovered += next.hits;
    const change = trace.speech.find(s => s.kind === "say" && s.t >= 60);
    assert(change);
    change.place = "c";
    const mixed = report();
    assert.equal(mixed.summary.minutes, 2);
    assert.equal(mixed.summary.single, 1);
    assert.equal(mixed.minutes[1]?.reduce((n, r) => n + r.hits, 0), expected);
    counts.mixed++;
    change.place = "";
    const missing = report();
    assert.equal(missing.summary.minutes, 1);
    assert.equal(missing.summary.unknown, 1);
    assert.equal(missing.summary.single, 1);
    counts.missing++;
  }
}
for (const pooled of [false, true]) {
  let index = 0;
  chime(Boolean(values.reserved), pooled, (_, lines) => check(lines, index++ < (pooled ? 8 : 2) ? results.development : results.check));
}
assert.equal(results.development.dinners, 10);
assert.equal(results.check.dinners, values.reserved ? 10 : 0);
console.log(JSON.stringify({ source: "CHiME-6", ...results }, null, 2));
