import { expect, test } from "vitest";
import { checkVoice, type VoiceSheet } from "./personal-talk-voice.ts";
import { echoes, givesOf, onceMemory } from "./personal-talk-once.ts";
import { talkWorld } from "./personal-talk-world.ts";
import { TALK_DEFAULT } from "./personal-talk.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { Option } from "./personal-types.ts";

test("a line is read for what it gives, and for the same words as another line", () => {
  expect([givesOf("Perfect, thanks. Look after yourself."), givesOf("Bye! Take good care of yourself."), givesOf("That's $90.")]).toEqual([["wish", "thanks"], ["wish", "bye"], []]);
  // Three words in a row anywhere, or the same two words at the start of a sentence. One shared word or the name of a drink is no echo.
  expect([echoes("Perfect, thanks. Look after yourself.", "Just look after yourself."), echoes("That's all, thank you. Goodbye.", "That's all done, thanks."),
    echoes("Hello.", "Hello."), echoes("Yes, some mate would be lovely.", "Do you want some mate?")]).toEqual([true, true, false, false]);
});

test("nobody gives the same kind of wish, thanks or goodbye twice in one meeting", () => {
  const m = onceMemory(), may = (line: string, now: number, since?: number) => m.allows("tomas", line, now, since);
  expect(may("Bye, take care.", 100)).toBe(true);
  m.said("tomas", "Thank you. Look after yourself.", 100);
  // The wish and the thanks are given. A goodbye without them is still free, and so are all words to somebody else.
  expect([may("Bye, take care.", 110), may("Thanks, bye.", 110), may("Bye.", 110), m.allows("vale", "Bye, take care.", 110)]).toEqual([false, false, true, true]);
  // The moment says when the meeting began: a new one is free again. Without that a meeting is over after half an hour.
  expect([may("Bye, take care.", 400, 300), may("Bye, take care.", 400, 90), may("Bye, take care.", 1901)]).toEqual([true, false, true]);
  // What I gave comes over a scene cut. A memory from before this rule has no such part and still loads.
  const after = onceMemory();
  after.clock.load(m.clock.save());
  expect(after.allows("tomas", "Bye, take care.", 110, 0)).toBe(false);
  (after.clock.load as (saved?: string) => void)(undefined);
  expect(after.allows("tomas", "Bye, take care.", 110, 0)).toBe(true);
});

test("nobody repeats the words just heard, but a greeting is answered in kind", () => {
  const m = onceMemory();
  // I am shown the same line at each look until it is read: the first hearing counts.
  for (const now of [100, 104, 128]) m.hears("nico", "That's all done, thanks.", now);
  expect([m.allows("nico", "That's all, thank you. Goodbye.", 105), m.allows("nico", "Thank you. Goodbye.", 105), m.allows("nico", "That's all, thank you. Goodbye.", 131)]).toEqual([false, true, true]);
  m.hears("lucia", "Good morning, Nico.", 200);
  expect([m.allows("lucia", "Good morning, Lucía.", 203), m.allows("lucia", "Good morning, Lucía.", 203, undefined, true)]).toEqual([false, true]);
  // Two customers one after the other: what the first said and got closes nothing for the second.
  const seller = onceMemory();
  seller.hears("tomas", "Just look after yourself.", 300);
  seller.said("tomas", "Thanks.", 302);
  expect([seller.allows("tomas", "Perfect, thanks. Look after yourself.", 304, 290), seller.allows("lucia", "Perfect, thanks. Look after yourself.", 304, 303)]).toEqual([false, true]);
});

const raw = { form: "voice-1", person: "n", subjects: [], moves: {}, moments: {
  "till.thanks/seller": { stranger: ["Thank you. Look after yourself.", "Thanks."] }, "till.bye.back/seller": { known: ["Bye, take care."], stranger: ["See you. Take care of yourself.", "Bye."] },
  "till.bye/customer": { stranger: ["That's all, thank you. Goodbye."] }, "till.greet.back/customer": { stranger: ["Good morning."] },
  "till.total/seller": { price: ["{price}, thank you."] }, "till.pay/customer": { cash: ["That's all for today."] } } };
const sheet = checkVoice(raw).sheet as VoiceSheet, RULES = ["talk", "voice sheet", "day memory", "spoken forms", "an answer answers", "once in a meeting"] as const;
const spec = { id: "n", name: "Nico Rey", goal: "", home: "flat", knows: ["k"] } as unknown as AgentMindSpec;
const say = (listener: string, lines: string[]): Option => ({ verb: "say", params: {}, goal: "moment/thanks", drive: "company", speech: { act: "tell", topic: "till", listener, lines } }) as unknown as Option;

test("at a till a line that I may not say gives way to the next set, and with none left I only nod", () => {
  const chat = talkWorld(spec, TALK_DEFAULT, () => .5, undefined, [sheet]);
  chat.see(36000, "shop", ["k"], RULES);
  chat.applied(say("k", ["Thank you. Look after yourself."]), "Thank you. Look after yourself.", 36000);
  chat.see(36004, "shop", ["k"], RULES);
  // Somebody I know: my goodbye for them holds a wish that I gave, so the plain goodbye of the next set is said. Thanks are given too.
  expect([chat.momentLines("till.bye.back", "k", { as: "seller" }), chat.momentLines("till.thanks", "k", { as: "seller" })]).toEqual([["Bye."], undefined]);
  // The words just heard: "That's all ..." after "That's all done, thanks." is not said. A greeting may come back as it came.
  expect([chat.momentOf("That's all done, thanks.", "x"), chat.momentLines("till.bye", "x", { as: "customer" })]).toEqual([undefined, undefined]);
  expect([chat.momentOf("Good morning.", "x"), chat.momentLines("till.greet.back", "x", { as: "customer" })]).toEqual(["till.greet.back", ["Good morning."]]);
  // No nod can stand for the price or for a word as I pay: they are never closed, though thanks were given and the words were just heard.
  expect([chat.momentLines("till.total", "k", { as: "seller", price: "$90" }), chat.momentLines("till.pay", "x", { as: "customer", method: "cash" })]).toEqual([["$90, thank you."], ["That's all for today."]]);
  // The next customer: a new meeting, and what the seller gave and heard with the first closes nothing.
  chat.see(36030, "shop", ["y"], RULES);
  expect([chat.momentLines("till.thanks", "y", { as: "seller", since: 36020 }), chat.momentLines("till.thanks", "k", { as: "seller", since: 36020 })]).toEqual([["Thank you. Look after yourself.", "Thanks."], ["Thank you. Look after yourself.", "Thanks."]]);
  // Without the rule every line of the first set stays.
  const old = talkWorld(spec, TALK_DEFAULT, () => .5, undefined, [sheet]);
  old.see(36000, "shop", ["k"], RULES.slice(0, 5));
  old.applied(say("k", ["Thank you. Look after yourself."]), "Thank you. Look after yourself.", 36000);
  expect([old.momentLines("till.bye.back", "k", { as: "seller" }), old.momentOf("That's all done, thanks.", "x"), old.momentLines("till.bye", "x", { as: "customer" })]).toEqual([["Bye, take care."], undefined, ["That's all, thank you. Goodbye."]]);
});
