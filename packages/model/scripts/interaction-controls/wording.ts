// Aggregate comparisons only. Never save the human words or individual pairs.
import { parseArgs } from "node:util";
import assert from "node:assert/strict";
import { chime } from "./sources.ts";
import type { ContextLine } from "../../src/measure/reply-pairs.ts";
import { sharedWording } from "../../src/measure/shared-replies.ts";
import { overlappingStarts } from "../../src/measure/speech-overlap.ts";
import { spokenWords } from "../../src/measure/conversation-timing.ts";

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const summaries = new Map<string, { opportunities: number; matches: number; injected: number }>();
const results = [];
for (const [i, s] of chime(Boolean(values.reserved), false, (id, lines) => {
  const { opportunities, same } = sharedWording(lines);
  let injected = 0;
  // Replace only the second line of a pair. Do not change timing, speaker or room.
  // Keep the local tests separate so neighbors cannot displace another injection.
  for (const [j, a] of lines.entries()) {
    if (spokenWords(a.text) < 5) continue;
    let b: ContextLine | undefined;
    for (let k = j + 1; k < lines.length; k++) {
      const r = lines[k];
      if (!r || r.start - a.start > 3) break;
      if (a.room === r.room && a.speaker !== r.speaker) { b = r; break; }
    }
    if (!b || sharedWording([a, b]).same.length) continue;
    const repeated: ContextLine = { ...b, text: a.text };
    assert.equal(sharedWording([a, repeated]).same.length, 1);
    assert.equal(sharedWording([a, { ...repeated, start: a.start + 4 }]).same.length, 0);
    assert.equal(sharedWording([a, { ...repeated, speaker: a.speaker }]).same.length, 0);
    assert.equal(sharedWording([a, { ...repeated, room: a.room + "/other" }]).same.length, 0);
    injected++;
  }
  assert(injected > 0);
  summaries.set(id, { opportunities, matches: same.length, injected });
}).entries()) {
  const exact = s.intervals.map(r => {
    assert(r.words && r.words > 0);
    return { ...r, words: r.words };
  });
  const whole = exact.map(r => ({ ...r, start: Math.floor(r.start / 1000), end: Math.floor(r.end / 1000) }));
  const atPace = (pace: number) => overlappingStarts(whole.map(r => ({
    ...r, end: r.start + Math.max(1, Math.round(r.words / pace)),
  })));
  // Move one additional voice inside each annotation, then onto its
  // edges. Exclude zero-length intervals from this positive control.
  let tested = 0;
  for (const a of exact) {
    if (a.start === a.end) continue;
    const start = (a.start + a.end) / 2;
    const b = { ...a, speaker: "other/" + a.speaker, start };
    assert.equal(overlappingStarts([a, b]).during, 1);
    for (const change of [{ speaker: a.speaker }, { room: "other/" + a.room }, { start: a.start }, { start: a.end }])
      assert.equal(overlappingStarts([a, { ...b, ...change }]).during, 0);
    assert.equal(overlappingStarts([a, b, { ...b, speaker: "third/" + a.speaker, start: (start + a.end) / 2 }]).duringTwo, 1);
    tested++;
  }
  results.push({ id: s.id, development: i < 2, ...summaries.get(s.id), overlap: { tested,
    annotated: overlappingStarts(exact), rounded: overlappingStarts(whole),
    slow: atPace(2.65), middle: atPace(3.30), fast: atPace(3.94) } });
}
console.log(JSON.stringify({ source: "CHiME-6", results }, null, 2));
