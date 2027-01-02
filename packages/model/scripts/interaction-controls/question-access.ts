// Development and check share the frozen split in sources.ts. Keep the
// transcript in memory. Nothing here estimates what a real listener heard.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { questionParts } from "../../src/measure/question-access.ts";
import { chime } from "./sources.ts";

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const counters = () => ({ lines: 0, marks: 0, questions: 0, pairs: 0, whole: 0, fragment: 0, absent: 0, ambiguous: 0,
  hiddenMarker: 0, repeated: 0 });
const reports: { id: string; split: string; counts: ReturnType<typeof counters> }[] = [];
for (const pooled of [false, true]) {
  let index = 0;
  chime(Boolean(values.reserved), pooled, (id, lines) => {
    const split = index++ < (pooled ? 8 : 2) ? "development" : "check";
    const counts = counters();
    const last = new Map<string, typeof lines[number]>();
    for (const line of lines) {
      counts.lines++;
      const key = JSON.stringify([line.speaker, line.room]);
      const previous = last.get(key);
      last.set(key, line);
      if (!/[?？]/u.test(line.text)) continue;
      counts.marks++;
      // Take an entire marked question without another sentence or a
      // stand-alone punctuation token. The boundaries are known by construction.
      const q = line.text.trim().split(/\s+/u);
      if (q.length < 2 || !/^[^.!?？]+[?？]$/u.test(line.text.trim()) || q.some(w => !/[\p{L}\p{N}]/u.test(w))) continue;
      counts.questions++;
      if (!previous || line.start < previous.start || line.start - previous.start > 12 || /[?¿？]/u.test(previous.text)) continue;
      const other = previous.text.trim().split(/\s+/u);
      if (other.some(w => !/[\p{L}\p{N}]/u.test(w))) continue;
      counts.pairs++;
      // Put the question before a separate utterance by the same speaker.
      // Verify each artificial mask against known source positions. A repeated
      // word may be genuinely unlocatable. Never accept a wrong definite result.
      const source = [...q, ...other].join(" ");
      const trial = (heard: string, expected: "whole" | "fragment" | "absent", n: number) => {
        const result = questionParts(source, heard);
        const [row] = result;
        assert(row && result.length === 1 && row.words === q.length);
        assert(row.certain <= n && n <= row.possible);
        if (row.access === "ambiguous") counts.ambiguous++;
        else { assert.equal(row.access, expected); counts[expected]++; }
        if (expected !== "whole" && row.marker === "absent") counts.hiddenMarker++;
      };
      trial(q.join(" ") + " ...", "whole", q.length);
      trial([...q.slice(0, -1), "...", ...other].join(" "), "fragment", q.length - 1);
      trial("... " + other.join(" "), "absent", 0);
      // A single identical occurrence with a valid source on both sides
      // of the sentence break cannot be attributed to either side.
      const word = q[0];
      if (word) {
        assert.equal(questionParts(q.join(" ") + " " + word, word)[0]?.access, "ambiguous");
        counts.repeated++;
      }
    }
    reports.push({ id, split, counts });
  });
}
const totals = ["development", "check"].flatMap(split => {
  const all = reports.filter(r => r.split === split);
  if (!all.length) return [];
  const c = counters();
  for (const { counts } of all) for (const key of Object.keys(c) as (keyof typeof c)[]) c[key] += counts[key];
  assert(c.pairs > 0 && c.repeated === c.pairs && c.hiddenMarker === c.pairs * 2);
  assert.equal(c.whole + c.fragment + c.absent + c.ambiguous, c.pairs * 3);
  return [{ split, ...c }];
});
console.log(JSON.stringify({ source: "CHiME-6", totals, reports }, null, 2));
