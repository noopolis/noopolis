// Aggregate only. CHiME has speakers, not addressees, comprehension or labels for forgetfulness.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { chime } from "./sources.ts";
import { openingReuse, openingShown } from "../../src/measure/repeated-openings.ts";
import { spokenAddress } from "../../src/measure/named-listeners.ts";
import { textArtifact } from "../../src/measure/visible-text.ts";
import { repeatedExchanges } from "../../src/measure/repeated-exchanges.ts";
import type { ContextLine } from "../../src/measure/reply-pairs.ts";

// Corrupt exactly one word either in the terminal question or outside
// it. Both renderings lose the same number of words. Use a fixed two-word
// lead-in to avoid requiring multiple clauses in a transcript segment.
function masks(lines: readonly ContextLine[]) {
  let pairs = 0, intact = 0, incomplete = 0;
  for (const line of lines) {
    const question = /([^.!?？]+[?？])\s*$/u.exec(line.text)?.[1]?.trim();
    if (!question) continue;
    const tokens = question.split(/\s+/u);
    const choices = tokens.flatMap((w, i) => /^[\p{L}\p{N}'’]+$/u.test(w) ? [i] : []);
    const target = choices[Math.floor(choices.length / 2)];
    if (target === undefined || tokens.length < 2) continue;
    const start = { ...line, text: question };
    const copy = { ...start, start: start.start + 600 };
    const form = openingReuse([start, copy]).rows.find(r => r.kind === "question");
    if (!form) continue;
    pairs++;
    if (openingShown("question", form.matched, "... thing. " + question, true)) intact++;
    tokens[target] = "...";
    if (!openingShown("question", form.matched, "One thing. " + tokens.join(" "), true)) incomplete++;
  }
  return { pairs, intact, incomplete };
}

// Use the speaker alone. Preserve natural repeats in the count, then
// separately check exact copies and changes of speaker in isolation.
function openings(lines: readonly ContextLine[]) {
  const { questions, greetings, rows } = openingReuse(lines);
  let found = 0, planted = 0, changedSpeaker = 0;
  for (const line of lines) {
    const singleton = openingReuse([line]);
    if (!singleton.questions && !singleton.greetings) continue;
    const repeat = { ...line, start: line.start + 600 };
    planted += singleton.questions + singleton.greetings;
    found += openingReuse([line, repeat]).rows.length;
    changedSpeaker += openingReuse([line, { ...repeat, speaker: repeat.speaker + "-different" }]).rows.length;
  }
  assert.equal(found, planted);
  assert.equal(changedSpeaker, 0);
  return { questions, greetings, planted, found, changedSpeaker,
    repeatedQuestions: rows.filter(r => r.kind === "question").length,
    repeatedGreetings: rows.filter(r => r.kind === "greeting").length,
    afterFiveMinutes: rows.filter(r => r.next.start - r.first.start >= 300).length };
}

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
  const originals = lines.filter(r => textArtifact(r.text)).length;
  const damaged = lines.filter(r => textArtifact(r.text + " \\") === "stray final backslash").length;
  const fragments = lines.filter(r => textArtifact(r.text + "…")).length;
  const handles = lines.filter(r => spokenAddress("Hi @testreader, " + r.text)?.handle).length;
  const emails = lines.filter(r => spokenAddress("Hi user@testreader, " + r.text)?.handle).length;
  const greetings = lines.filter(r => spokenAddress("Alright, Testreader. " + r.text)?.name === "testreader").length;
  const subjects = lines.filter(r => spokenAddress("Alright, Testreader will help. " + r.text)?.name === "testreader").length;
  const originalHandles = lines.filter(r => spokenAddress(r.text)?.handle).length;
  assert(handles === lines.length && greetings === lines.length && !subjects && !emails);
  const visible = { lines: lines.length, originals, damaged, fragments, handles, emails, greetings, subjects, originalHandles };
  return { id, visible, openings: openings(lines), masks: masks(lines), changes, eligible: eligible.length, answerMatches, observed: links.length, planted, found, swapped, alsoFlagged };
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
