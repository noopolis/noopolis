// Aggregate only. CHiME has speakers, not addressees, comprehension or labels for forgetfulness.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { chime } from "./sources.ts";
import { repeatedExchanges } from "../../src/measure/repeated-exchanges.ts";
import type { ContextLine } from "../../src/measure/reply-pairs.ts";

function check(id: string, lines: readonly ContextLine[]) {
  const { changes, eligible, answerMatches, links } = repeatedExchanges(lines);
  let planted = 0, found = 0, swapped = 0, alsoFlagged = 0;
  for (const [i, { opening, reply }] of eligible.entries()) {
    const repeat = { ...opening, start: reply.start + 600 };
    const later = { ...reply, start: repeat.start + reply.start - opening.start };
    // An isolated return at the same spacing, then the same reply after a different
    // recorded utterance by the original speaker. Topic may persist in the control.
    const experiment = (line: ContextLine) => repeatedExchanges([opening, reply, line, later]).links.length;
    planted++;
    found += experiment(repeat);
    const other = eligible.find((v, j) => j > i && v.opening.speaker === opening.speaker
      && v.opening.start - opening.start >= 300 && v.opening.text !== opening.text);
    if (!other) continue;
    swapped++;
    alsoFlagged += experiment({ ...repeat, text: other.opening.text });
  }
  assert(planted > 0 && planted === found && swapped > 0);
  return { id, changes, eligible: eligible.length, answerMatches, observed: links.length, planted, found, swapped, alsoFlagged };
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" } } });
const results = [];
for (const additional of [false, true]) {
  const dinners: ReturnType<typeof check>[] = [];
  chime(Boolean(values.reserved), additional, (id, lines) => dinners.push(check(id, lines)));
  const size = additional ? 8 : 2;
  assert.equal(dinners.length, size * (values.reserved ? 2 : 1));
  results.push(...dinners.map((d, i) => ({ development: i < size, located: !additional, ...d })));
}
console.log(JSON.stringify({ source: "CHiME-6", results }, null, 2));
