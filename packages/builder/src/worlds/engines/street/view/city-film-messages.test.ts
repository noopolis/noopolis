import assert from "node:assert/strict";
import { test } from "vitest";
import { groundedMessage, messageAsk, MESSAGE_TOKENS, writeMessage } from "./city-film-messages.ts";
import type { FilmMessage } from "./city-film-plan.ts";
import type { StoryTeller } from "./city-story-voice.ts";

const cast = (first: string) => ({ id: first.toLowerCase(), name: first + " Bakker", first });
const LEAVE: FilmMessage = {
  from: cast("Fatima"), to: [cast("Marco"), cast("Jesse"), cast("Yara")],
  facts: ["The Bakker family lives in De Wallen, Amsterdam.", "Fatima is leaving home now and walking to Café 't Mandje.",
    "Marco and Jesse are at Café 't Mandje already.", "Yara stays at home."],
  ask: "Fatima tells the family Fatima is leaving home now for Café 't Mandje.",
  authored: "Leaving home now, on my way to Café 't Mandje.", avoid: ["Fatima", "Yara"],
};
const settle = (): Promise<void> => new Promise(done => setTimeout(done, 0));

test("the ask is one short message as the sender, from the facts, with a worked example", () => {
  const ask = messageAsk(LEAVE);
  assert.equal(ask.maxTokens, MESSAGE_TOKENS);
  assert.match(ask.system, /as Fatima/);
  assert.ok(ask.turns.length === 3 && ask.turns.at(-1)!.includes("- Marco and Jesse are at Café 't Mandje already."));
});

test("a model line is kept when it names only what the facts hold, cleaned of quotes, prefixes and emoji", () => {
  assert.equal(groundedMessage("Fatima: \"Leaving now, walking to Café 't Mandje. See you soon, Marco!\" 🙂", LEAVE),
    "Leaving now, walking to Café 't Mandje. See you soon, Marco!");
  assert.equal(groundedMessage("<think>hmm</think>On my way to 't Mandje.", LEAVE), "On my way to 't Mandje.");
});

test("a model line is dropped when it invents, names the sender or someone it avoids, or runs long", () => {
  for (const reply of [
    "Leaving now for the Rijksmuseum.",
    "Leaving at 8 to meet Pieter.",
    "Fatima is leaving home now.",
    "See you there, Yara!",
    "ok",
    "Leaving home now and walking to Café 't Mandje where Marco and Jesse are already waiting for me, I will be there very soon, see you all!",
  ]) assert.equal(groundedMessage(reply, LEAVE), null, reply);
});

test("the authored line shows at once and stays when there is no model, it fails, or its line is not grounded", async () => {
  assert.deepEqual([writeMessage(LEAVE, undefined).text(), writeMessage(LEAVE, undefined).source], [LEAVE.authored, "authored"]);
  for (const writer of [async () => null, async () => { throw Error("no GPU"); }, async () => "Off to the Rijksmuseum!"] satisfies StoryTeller[]) {
    const said = writeMessage(LEAVE, writer);
    await settle();
    assert.deepEqual([said.text(), said.source], [LEAVE.authored, "authored"]);
  }
});

test("the model's grounded line replaces the authored one when it comes, and a cancelled ask is dropped", async () => {
  const said = writeMessage(LEAVE, async () => "Heading to 't Mandje now. See you soon, Jesse!");
  assert.equal(said.text(), LEAVE.authored);
  const heard: string[] = [];
  said.onReply(text => heard.push(text));
  await settle();
  assert.deepEqual([said.text(), said.source, heard], ["Heading to 't Mandje now. See you soon, Jesse!", "model", ["Heading to 't Mandje now. See you soon, Jesse!"]]);
  let release: (text: string) => void = () => {};
  const late = writeMessage(LEAVE, () => new Promise(done => { release = done; }));
  late.cancel();
  release("On my way to 't Mandje.");
  await settle();
  assert.equal(late.source, "authored");
});
