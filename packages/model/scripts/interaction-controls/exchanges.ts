import { pickupCounts } from "../../src/measure/proposed-pickups.ts";
import { futureCounts } from "../../src/measure/future-sequences.ts";
import { sharedWorkCounts } from "../../src/measure/shared-work.ts";
import { ownWorkCounts, type WorkRule } from "../../src/measure/repeated-work.ts";
import { firstPersonCounts } from "../../src/measure/first-person-reuse.ts";
// Aggregate only. CHiME has speakers, not addressees, comprehension or labels for forgetfulness.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { chime } from "./sources.ts";
import { openingReuse, openingShown } from "../../src/measure/repeated-openings.ts";
import { joinedContributions, joinedPhraseProfile, phraseReuse } from "../../src/measure/phrase-reuse.ts";
import { severalCounts } from "../../src/measure/several-speakers.ts";
import { sharedCounts } from "../../src/measure/shared-wording.ts";
import { pairedRepetition, pairCounts } from "../../src/measure/paired-repetition.ts";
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

// Non-overlapping complete clips, anchored once at the first onset of
// each dinner. Do not count earlier speech outside the observation window.
function clips(lines: readonly ContextLine[], seconds: number) {
  const start = lines[0]?.start ?? 0;
  const count = Math.floor(((lines.at(-1)?.start ?? start) - start) / seconds);
  const windows = Array.from({ length: count }, (): ContextLine[] => []);
  for (const line of lines) windows[Math.floor((line.start - start) / seconds)]?.push(line);
  return windows.map(window => {
    const { eligible, opportunities, spans, rows } = phraseReuse(window);
    // Join before pooling rooms within this one dinner.
    const pool = (rows: readonly ContextLine[]) => rows.map(l => ({ ...l, room: "dinner" }));
    const all = pool(window), joined = pool(joinedContributions(window));
    return { lines: window.length, eligible, opportunities, spans, hits: rows.length,
      pickups: pickupCounts(all), joinedPickups: pickupCounts(joined),
      several: severalCounts(all), joinedSeveral: severalCounts(joined),
      firstPerson: firstPersonCounts(all), joinedFirstPerson: firstPersonCounts(joined),
      sameWork: firstPersonCounts(all, "work"), joinedWork: firstPersonCounts(joined, "work"),
      own: ownWorkCounts(all), joinedOwn: ownWorkCounts(joined),
      actionPhrase: ownWorkCounts(all, "phrase"), joinedActionPhrase: ownWorkCounts(joined, "phrase"),
      shared: sharedCounts(window), joinedShared: sharedCounts(joinedContributions(window)),
      pairs: pairCounts(window), joinedPairs: pairCounts(joinedContributions(window)),
      identical: rows.filter(r => r.identical).length, joined: joinedPhraseProfile(window) };
  });
}

function testSeveral(lines: readonly ContextLine[], expected: number) {
  let found = 0, sameSpeaker = 0, otherPlace = 0, tied = 0, late = 0;
  for (const line of lines) {
    const first = { ...line, room: "a", speaker: "a" };
    const second = { ...first, start: first.start + 1, speaker: "b" };
    const third = { ...first, start: first.start + 300, speaker: "c" };
    const hits = (patch: Partial<ContextLine>) => severalCounts([first, second, { ...third, ...patch }]).hits;
    found += hits({});
    sameSpeaker += hits({ speaker: first.speaker });
    otherPlace += hits({ room: "b" });
    tied += hits({ start: second.start });
    late += hits({ start: third.start + 1 });
  }
  assert.equal(found, expected);
  assert(!sameSpeaker && !otherPlace && !tied && !late);
  return { found, sameSpeaker, otherPlace, tied, late };
}

function testFutures(lines: readonly ContextLine[], rule: "work" | "words" = "words") {
  const count = (rows: ContextLine[]) => firstPersonCounts(rows, rule);
  let cases = 0, found = 0, same = 0, tied = 0, late = 0, elsewhere = 0, alsoOwn = 0;
  for (const source of lines) {
    if (!count([source]).eligible) continue;
    const next = { ...source, speaker: "another", start: source.start + 300 };
    cases++;
    found += count([source, next]).fresh;
    same += count([source, { ...next, speaker: source.speaker }]).matches;
    tied += count([source, { ...next, start: source.start }]).matches;
    late += count([source, { ...next, start: next.start + 1 }]).matches;
    elsewhere += count([source, { ...next, room: "elsewhere" }]).matches;
    const back = count([source, { ...next, start: source.start + 1 }, { ...source, start: next.start }]);
    if (back.matches === 2 && back.fresh === 1) alsoOwn++;
  }
  assert.equal(cases, found);
  assert.equal(cases, alsoOwn);
  assert(!same && !tied && !late && !elsewhere);
  return { cases, found, same, tied, late, elsewhere, alsoOwn };
}

// Keep the two natural speaking times and identities. Replace the words
// of consecutive turns by this speaker in isolation. A recurring verb
// and modifier can also flag a different object. Count that ambiguity.
function ownFutures(lines: readonly ContextLine[], rule: WorkRule = "brief") {
  const count = (rows: readonly ContextLine[]) => ownWorkCounts(rows, rule);
  const prior = new Map<string, ContextLine>();
  let pairs = 0, caught = 0, literal = 0, changed = 0, negated = 0, another = 0, ambiguous = 0;
  const samples = [
    ["I’ll check on the kettle.", "I will check that kettle.", "I will check the tap."],
    ["Tomorrow I'll bring eggs.", "Okay. I'll bring some eggs.", "I'll bring coffee."],
    ["I'll pick up the key.", "I will pick up another key.", "I'll pick up bags."],
  ] as const;
  for (const line of lines) {
    const previous = prior.get(line.speaker);
    prior.set(line.speaker, line);
    if (!previous || line.start <= previous.start || line.start - previous.start > 300) continue;
    const [original, alternative, other] = samples[pairs % samples.length] ?? samples[0];
    const a = { ...previous, text: original }, b = { ...line, text: alternative };
    pairs++;
    caught += count([a, b]).additional;
    literal += phraseReuse([a, b]).rows.length;
    changed += count([a, { ...b, text: other }]).matches;
    negated += count([a, { ...b, text: alternative.replace(/I(?:'ll| will)/u, "I will not") }]).matches;
    another += count([a, { ...b, speaker: "other/" + line.speaker }]).matches;
    ambiguous += count([{ ...a, text: "I'll make hot coffee." }, { ...b, text: "I'll make hot tea." }]).matches;
  }
  assert(pairs > 0 && pairs === caught && !literal && !changed && !negated && !another);
  assert.equal(ambiguous, rule === "brief" ? pairs : 0);
  return { pairs, caught, literal, changed, negated, another, ambiguous, natural: count(lines) };
}

// Keep real speaker changes, rooms and times. Only the wording in each
// isolated pair is artificial. Separate joint proposals from two offers.
function otherFutures(lines: readonly ContextLine[]) {
  const last = new Map<string, ContextLine>();
  let pairs = 0, offers = 0, together = 0, different = 0, alone = 0, negated = 0;
  for (const line of lines) {
    const previous = last.get(line.room);
    last.set(line.room, line);
    if (!previous || previous.speaker === line.speaker || line.start <= previous.start || line.start - previous.start > 300) continue;
    const a = { ...previous, text: "I’ll get some bread and check on the kettle." };
    const b = { ...line, text: "I will check that kettle now." };
    pairs++;
    offers += sharedWorkCounts([a, b]).personal;
    const joint = sharedWorkCounts([a, { ...b, text: "Let's check the kettle." }]);
    together += joint.matches - joint.personal;
    different += sharedWorkCounts([a, { ...b, text: "I'll check the kettle switch." }]).personal;
    alone += sharedWorkCounts([a, { ...b, speaker: a.speaker }]).personal;
    negated += sharedWorkCounts([a, { ...b, text: "I will not check the kettle." }]).personal;
  }
  assert(pairs > 0 && pairs === offers && pairs === together && !different && !alone && !negated);
  return { pairs, offers, together, different, alone, negated, natural: sharedWorkCounts(lines), joined: sharedWorkCounts(joinedContributions(lines)) };
}

function testShared(lines: readonly ContextLine[]) {
  let recovered = 0, identical = 0, sameSpeaker = 0, otherRoom = 0, late = 0, tied = 0;
  for (const line of lines) {
    const next = { ...line, start: line.start + 30, speaker: "other/" + line.speaker };
    const count = (change: Partial<ContextLine>) => sharedCounts([line, { ...next, ...change }]);
    recovered += count({ text: "Yes, " + next.text }).hits;
    identical += count({}).identical;
    sameSpeaker += count({ speaker: line.speaker }).hits;
    otherRoom += count({ room: "other/" + line.room }).hits;
    late += count({ start: next.start + 1 }).hits;
    tied += count({ start: line.start }).hits;
  }
  const natural = sharedCounts(lines);
  assert.equal(natural.eligible, recovered);
  assert.equal(natural.eligible, identical);
  assert(!sameSpeaker && !otherRoom && !late && !tied);
  return { ...natural, recovered, identicalControls: identical, sameSpeaker, otherRoom, late, tied };
}

function testPairRepetition(lines: readonly ContextLine[]) {
  const previous = new Map<string, ContextLine>();
  let cases = 0, recovered = 0, changedRoom = 0, changedVoice = 0, afterWindow = 0, oneSide = 0;
  for (const second of lines) {
    const first = previous.get(second.room);
    previous.set(second.room, second);
    if (!first || !pairedRepetition([first, second]).eligible) continue;
    cases++;
    const again = { ...first, text: "Ah, " + first.text, start: first.start + 300 };
    const reply = { ...second, text: "Well, " + second.text, start: second.start + 300 };
    const hits = (a: ContextLine, b: ContextLine) => pairedRepetition([first, second, a, b]).rows.length;
    recovered += hits(again, reply);
    changedRoom += hits({ ...again, room: "elsewhere" }, { ...reply, room: "elsewhere" });
    changedVoice += hits(again, { ...reply, speaker: "somebody else" });
    afterWindow += hits({ ...again, start: again.start + 1 }, { ...reply, start: reply.start + 1 });
    oneSide += hits(again, { ...reply, text: "uniqueA uniqueB uniqueC uniqueD" });
  }
  assert(cases && cases === recovered && !changedRoom && !changedVoice && !afterWindow && !oneSide);
  return { ...pairCounts(lines), joined: pairCounts(joinedContributions(lines)), cases, recovered, changedRoom, changedVoice, afterWindow, oneSide };
}

// Plant different jobs using the original rooms, speakers and onsets.
// Change one condition at a time. Only the summary leaves this process.
function testFutureSequences(lines: readonly ContextLine[]) {
  const byRoom = new Map<string, ContextLine[]>();
  let planted = 0, found = 0, wrongRoom = 0, oneSpeaker = 0, tooLate = 0, broken = 0;
  for (const line of lines) {
    const prior = byRoom.get(line.room) ?? [];
    byRoom.set(line.room, [...prior.slice(-1), line]);
    const [first, middle] = prior;
    if (!first || !middle || first.speaker === middle.speaker || middle.speaker === line.speaker
      || middle.start - first.start > 30 || line.start - middle.start > 30) continue;
    const a = { ...first, text: "I’ll get the key." }, b = { ...middle, text: "Okay, we can carry this." };
    const c = { ...line, text: "Let's leave together." };
    planted++;
    found += futureCounts([a, b, c]).triples;
    wrongRoom += futureCounts([a, { ...b, room: b.room + "/other" }, c]).triples;
    oneSpeaker += futureCounts([a, { ...b, speaker: a.speaker }, { ...c, speaker: a.speaker }]).triples;
    tooLate += futureCounts([a, b, { ...c, start: b.start + 31 }]).triples;
    broken += futureCounts([a, { ...b, text: "Okay, where?" }, c]).triples;
  }
  const raw = futureCounts(lines);
  assert.equal(planted, raw.opportunities);
  assert.equal(found, planted);
  assert.equal(wrongRoom + oneSpeaker + tooLate + broken, 0);
  return { raw, joined: futureCounts(joinedContributions(lines)), planted, found, wrongRoom, oneSpeaker, tooLate, broken };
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
  const natural = phraseReuse(lines);
  let foundPhrases = 0, exactAfterVariant = 0, otherSpeakers = 0, afterWindow = 0;
  for (const line of lines) {
    const copy = { ...line, text: "Yes, " + line.text, start: line.start + 300 };
    foundPhrases += phraseReuse([line, copy]).rows.length;
    const recovered = phraseReuse([line, { ...copy, start: line.start + 10 }, { ...line, start: copy.start }]);
    if (recovered.rows.at(-1)?.identical) exactAfterVariant++;
    otherSpeakers += phraseReuse([line, { ...copy, speaker: "other/" + line.speaker }]).rows.length;
    afterWindow += phraseReuse([line, { ...copy, start: copy.start + 1 }]).rows.length;
  }
  assert.equal(natural.eligible, foundPhrases);
  assert.equal(natural.eligible, exactAfterVariant);
  assert(!otherSpeakers && !afterWindow);
  const phrases = { opportunities: natural.opportunities, spans: natural.spans, six: clips(lines, 360), ten: clips(lines, 600),
    eligible: natural.eligible, hits: natural.rows.length, identical: natural.rows.filter(r => r.identical).length,
    joined: joinedPhraseProfile(lines), foundPhrases, exactAfterVariant, otherSpeakers, afterWindow };
  const pickups = { raw: pickupCounts(lines), joined: pickupCounts(joinedContributions(lines)) };
  return { id, visible, phrases, pickups, futureSequences: testFutureSequences(lines), sharedWork: otherFutures(lines), own: ownFutures(lines), actionPhrase: ownFutures(lines, "phrase"), firstPerson: testFutures(lines), sameWork: testFutures(lines, "work"),
    several: testSeveral(lines, natural.eligible), shared: testShared(lines), pairs: testPairRepetition(lines), openings: openings(lines), masks: masks(lines), changes, eligible: eligible.length, answerMatches, observed: links.length, planted, found, swapped, alsoFlagged };
}

const { values } = parseArgs({ options: { reserved: { type: "boolean" }, "annotation-ties": { type: "boolean" } } });
assert.deepEqual(pickupCounts([
  { text: "I’ll grab the blue bag." }, { text: "I will get dressed." }, { text: "Let's pick up the mail." },
  { text: "I'm going to get the book and the pens." }, { text: "I'll check the supplies." },
]), { lines: 5, grab: 1, named: 2, items: 3 });
const results = [];
for (const additional of [false, true]) {
  const dinners: ReturnType<typeof check>[] = [];
  chime(Boolean(values.reserved), additional, (id, lines) => dinners.push(check(id, lines)), Boolean(values["annotation-ties"]));
  const size = additional ? 8 : 2;
  assert.equal(dinners.length, size * (values.reserved ? 2 : 1));
  results.push(...dinners.map((d, i) => ({ development: i < size, located: !additional, ...d })));
}
console.log(JSON.stringify({ source: "CHiME-6", orderWithinSecond: values["annotation-ties"] ? "annotation" : "onset", results }, null, 2));
