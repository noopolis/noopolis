// The tour's storyteller and its facts: every chapter of the real Amsterdam frame gets a title and an authored story that
// tells only its facts; a model's reply is kept only when it names nothing those facts do not, comes in late without
// holding anything up, and is dropped once its chapter is over.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { findMoments, type MomentKind } from "./city-moments.ts";
import { amsterdamMoments } from "./city-moments-test-support.ts";
import { storyClock, storyFacts, type StoryFacts } from "./city-story-facts.ts";
import { groundedStory, narrate, storyAsk, STORY_TOKENS, type StoryTeller } from "./city-story-voice.ts";

const fixture: unknown = JSON.parse(readFileSync(new URL("./city-moments.fixture.json", import.meta.url), "utf8"));
const { world } = await amsterdamMoments();
const facts: StoryFacts = {
  kind: "board", title: "Tram 5", scene: "Tram 5 is coming into Leidseplein",
  facts: ["Tram 5 is on its way to Leidseplein with dozens of riders aboard.", "Mateus waits at Leidseplein."],
  authored: "Tram 5 is coming into Leidseplein with dozens of riders aboard. Mateus waits at Leidseplein. Let's watch who gets on and off.",
};
const sentences = (text: string): number => text.match(/[.!?](\s|$)/g)?.length ?? 0;

test("every kind of chapter the frame shows gets a title and an authored story of two to four sentences, its facts alone", () => {
  const kinds = new Set<MomentKind>();
  for (const [index, moment] of findMoments(fixture, world).entries()) {
    const told = storyFacts(moment, fixture, world, { city: "Amsterdam", index, clock: index ? undefined : storyClock(fixture) });
    kinds.add(told.kind);
    assert.ok(told.title, moment.key);
    assert.ok(sentences(told.authored) >= 2 && sentences(told.authored) <= 4, told.authored);
    assert.doesNotMatch(told.authored, /\b(he|she|him|her|his)\b/i, "nobody's pronouns are guessed");
    assert.equal(groundedStory(told.authored, told, "Amsterdam", []), told.authored, "the authored story names only its facts");
  }
  assert.deepEqual([...kinds].sort(), ["board", "chat", "commute", "journey", "ride"]);
});

test("the clock is told in words with the sky", () => {
  const sky = { cloud: 0.1, rain: 0, wet: 0, sun: 0.9, wind: 0.1, direction: 0 };
  assert.deepEqual(storyClock({ agents: [], localMinute: 7 * 60 + 12, weather: sky }), { part: "morning", sentence: "It is 7:12 on a sunny morning." });
  assert.equal(storyClock({ agents: [], localMinute: 22 * 60 + 5, weather: { ...sky, rain: 0.5 } })?.sentence, "It is 22:05 on a rainy night.");
  assert.equal(storyClock({ agents: [] }), undefined);
});

test("the ask is one short chapter: the facts, what came before, a worked example and a token cap", () => {
  const ask = storyAsk(facts, "Amsterdam", ["Ana and Emre are together at Reestraat Bakery & Café"]);
  assert.equal(ask.maxTokens, STORY_TOKENS);
  assert.equal(ask.turns.length % 2, 1, "user and guide turns alternate and end on the chapter");
  const last = ask.turns.at(-1) ?? "";
  for (const line of [facts.scene, ...facts.facts, "Ana and Emre are together at Reestraat Bakery & Café"]) assert.ok(last.includes(line), line);
});

test("a reply is kept only when it names nothing the facts do not", () => {
  const ok = "Meanwhile, tram 5 rolls toward Leidseplein with dozens of riders aboard. Mateus is waiting there. Let’s watch.";
  assert.equal(groundedStory(ok, facts, "Amsterdam", []), ok);
  assert.equal(groundedStory("<think>plan</think> " + ok, facts, "Amsterdam", []), ok, "a thinking model's notes are left out");
  assert.equal(groundedStory("Tram 5 is near. Mateus meets Pieter at Leidseplein.", facts, "Amsterdam", []), null, "a made-up name");
  assert.equal(groundedStory("Pieter waits at Leidseplein. Tram 5 is coming.", facts, "Amsterdam", []), null, "even at the head of a sentence");
  assert.equal(groundedStory("Tram 5 comes into Leidseplein. She waits.", facts, "Amsterdam", []), null, "a guessed pronoun");
  assert.equal(groundedStory("Tram 5 comes into Leidseplein at 7:40. Mateus waits.", facts, "Amsterdam", []), null, "a made-up time");
  assert.equal(groundedStory("The camera shows tram 5. Mateus waits at Leidseplein.", facts, "Amsterdam", []), null, "talk of the camera");
  const earlier = ["Ana and Emre are together at Reestraat Bakery & Café"];
  assert.ok(groundedStory("While Ana and Emre stay in, tram 5 heads for Leidseplein. Mateus waits.", facts, "Amsterdam", earlier),
    "the opening sentence may link to an earlier scene");
  assert.equal(groundedStory("Tram 5 heads for Leidseplein. Ana and Emre walk past.", facts, "Amsterdam", earlier), null,
    "but no later sentence retells it as if it happened now");
  const long = "Tram 5 comes. Mateus waits. Riders look. Mateus smiles. Leidseplein is busy.";
  assert.equal(groundedStory(long, facts, "Amsterdam", []), "Tram 5 comes. Mateus waits. Riders look. Mateus smiles.", "four sentences at most");
});

test("narration shows the authored story at once and the model's when it comes, never after its chapter", async () => {
  assert.equal(narrate(facts, "Amsterdam", [], undefined).text(), facts.authored, "with no model the authored story is the story");
  const reply = "Meanwhile, tram 5 heads for Leidseplein. Mateus is waiting there.";
  let answer: (text: string) => void = () => {};
  const tell: StoryTeller = () => new Promise(resolve => { answer = resolve; });
  const early = narrate(facts, "Amsterdam", [], () => Promise.resolve(reply));
  await Promise.resolve();
  assert.equal(early.text(), reply, "a reply before the camera lands is shown as it lands");
  assert.equal(early.source, "model");
  const late = narrate(facts, "Amsterdam", [], tell), swapped: string[] = [];
  assert.equal(late.text(), facts.authored);
  late.onReply(text => swapped.push(text));
  answer(reply);
  await Promise.resolve();
  assert.deepEqual(swapped, [reply], "a late reply swaps in");
  const made = narrate(facts, "Amsterdam", [], () => Promise.resolve("Pieter rides tram 9 to Dam."));
  await Promise.resolve();
  assert.equal(made.text(), facts.authored, "a reply that makes things up is not shown");
  const over = narrate(facts, "Amsterdam", [], tell), after: string[] = [];
  over.text();
  over.onReply(text => after.push(text));
  over.cancel();
  answer(reply);
  await Promise.resolve();
  assert.deepEqual(after, [], "a chapter that is over takes no reply");
});

test("a name is checked as a whole word, so a cut-off one is not taken for the stop it starts", () => {
  const at: StoryFacts = { ...facts, scene: "Bus 22 rides toward Centraal Station", facts: ["Bus 22 is on its way to Centraal Station."] };
  assert.equal(groundedStory("Bus 22 heads for Centraal Station. At Centra riders change.", at, "Amsterdam", []), null);
  assert.ok(groundedStory("Bus 22 heads for Centraal Station. They’re almost there.", at, "Amsterdam", []), "a contraction at the head of a sentence is plain");
});

test("a small model's He or She in a chapter about one person is that person, so the story keeps them by name", () => {
  const ingrid: StoryFacts = { ...facts, kind: "ride", title: "Ingrid Visser", scene: "Ingrid rides tram 14",
    facts: ["Ingrid rides tram 14 toward Plantage Lepellaan."], authored: "Ingrid rides tram 14 toward Plantage Lepellaan." };
  assert.equal(groundedStory("Ingrid rides tram 14 toward Plantage Lepellaan. She left home just now. Let's watch.", ingrid, "Amsterdam", []),
    "Ingrid rides tram 14 toward Plantage Lepellaan. Ingrid left home just now. Let's watch.");
  const tram: StoryFacts = { ...ingrid, title: "Tram 14", facts: ["Tram 14 heads toward Plantage Lepellaan."] };
  assert.equal(groundedStory("Tram 14 heads toward Plantage Lepellaan. She is full today.", tram, "Amsterdam", []), null, "no person to stand for");
});
