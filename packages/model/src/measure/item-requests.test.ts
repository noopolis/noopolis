import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";

const row = (tick: number, kind: string, extra: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "a", place: "flat", room: "kitchen", ...extra });
const ask = row(1, "say", { to: "b", line: "r", text: "Dad, can you get my pencils down? They're on the fridge.", estimatedSpeechSec: 3 });
const hear = row(4, "heard", { agent: "b", band: "clear", line: "r" });
const prompt = row(5, "wake", { agent: "b", heardLines: ["r"], text: "A said: “Dad, can you get my pencils down? They're on the fridge.”" });
const comment = row(6, "say", { agent: "c", to: "a", text: "Hold on. Let me just\u2014one second." });
const offer = row(8, "hand", { agent: "b", to: "a", item: "Alma's colored pencils", transferId: "offer" });
const receipt = row(12, "take", { from: "b", item: "Alma's colored pencils", transferId: "offer" });
const seen = (...events: Record<string, unknown>[]) =>
  buildBehaviorTrace({ worldEvents: [row(0, "arrive"), ...events], simSecondsPerTick: 1, durationSec: 214 });
const audit = (...events: Record<string, unknown>[]) => auditBehavior(seen(...events)).review.itemRequests;

it("distinguishes speech, an offer, and the requester actually taking a matching object", () => {
  expect(audit(ask, hear, prompt, comment)).toMatchObject([{ agent: "a", to: "b", item: "pencils", delivery: "presented",
    firstAddressBack: { agent: "c", t: 6 }, receipt: null, observedAfterSec: 213, status: "no-recorded-receipt", stop: "recording-ended" }]);
  expect(audit(ask, hear, prompt, comment, offer)[0]).toMatchObject({ receipt: null, status: "offered" });
  expect(audit(ask, offer, receipt)[0]).toMatchObject({ status: "direct", receipt: { t: 12, fromAddressee: true, from: "b" } });
  expect(audit(ask, { ...offer, agent: "c" }, { ...receipt, from: "c" })[0]?.receipt)
    .toMatchObject({ fromAddressee: false, from: "c" });
  expect(audit(ask, { ...offer, to: "c" }, { ...receipt, agent: "c" })[0]?.receipt).toBeNull();
  expect(audit(ask, receipt)[0]?.status).toBe("unverified-pickup");
  expect(audit(ask, offer, { ...receipt, item: "pencil sharpener" })[0]?.receipt).toBeNull();
  const timeline = observerTimeline(seen(ask, hear, prompt, comment, offer, receipt));
  expect(timeline.pairs.some(r => r.label.includes("direct in 11s via b"))).toBe(true);
});

it("separates self-service from a deposit by another person and stops at a repeated request", () => {
  const deposit = row(7, "leave-item", { agent: "b", spot: "desk", transferId: "d", item: "pencil" });
  const take = row(9, "take", { transferId: "d", spot: "desk", item: "pencil" });
  expect(audit(ask, deposit)[0]?.status).toBe("left-on-surface");
  expect(audit(ask, deposit, take)[0]).toMatchObject({ status: "surface", receipt: { from: "b", sourceAfterRequest: true } });
  expect(audit(ask, { ...take, transferId: "", openingItem: "stock/1" })[0]?.status).toBe("self-pickup");
  const next = row(7, "say", { to: "c", text: "Mum, can you reach my pencil?" });
  expect(audit(ask, next, offer, receipt)).toMatchObject([
    { receipt: null, stop: "asked-again", observedAfterSec: 6 }, { receipt: { from: "b", fromAddressee: false } },
  ]);
  expect(audit(ask, { ...receipt, tick: 7 }, { ...offer, tick: 8 })[0]?.receipt).toBeNull();
});

it("skips vague, unaddressed, negated, metaphorical or unrelated questions", () => {
  for (const text of ["Can you give me a second?", "Could you hand it over?", "Can you not grab my pencil?",
    "Can you get me to the shop?", "Would you pass on my number?", "Can you get my pencil sharpener?"]) {
    expect(audit({ ...ask, text })).toEqual([]);
  }
  expect(audit({ ...ask, to: "" })).toEqual([]);
  expect(audit({ ...ask, text: "Could you please bring the blue book, please?" })[0]?.item).toBe("blue book");
  expect(audit({ ...ask, text: "Could you please bring the blue book?" }, offer, receipt)[0]?.receipt).toBeNull();
});

it.each([
  ["Will you pass me the salt", "salt", "question"],
  ["Could you get me my red pencils.", "red pencils", "question"],
  ["Dad, hand me that glass, please.", "glass", "imperative"],
  ["Please pass the bread.", "bread", "imperative"],
  ["Bring me those pens!", "pens", "imperative"],
  ["Can I borrow a blue pen?", "blue pen", "first-person"],
  ["Hey. Can I have the salt please", "salt", "first-person"],
  ["The napkins, please.", "napkins", "fragment"],
])("recognizes an addressed request in %s without depending on a question mark", (text, item, form) => {
  expect(audit({ ...ask, text })).toMatchObject([{ item, form, receipt: null }]);
});

it("keeps action, metaphor, conversation about requests and a mere preference out of the object screen", () => {
  for (const text of ["Can I get some sleep?", "I could use a napkin.", "Can you get the phone?",
    "Please don't pass me the salt.", "Does he ever pass me the salt?", "I said, can you give me a pen?",
    "If I forget, can you get me a pen?", "I can hand you my glass.", "Can you pass the salt to her?",
    "Can you get me a cup of tea?", "Can I have a word?", "Can you pass the salt and pepper?", "Tea?"]) {
    expect(audit({ ...ask, text }), text).toEqual([]);
  }
});

it("handles irregular plurals in custody, while distinct names stay separate", () => {
  const borrow = (text: string, item: string) => audit({ ...ask, text }, { ...offer, item }, { ...receipt, item })[0];
  expect(borrow("Pass me a glass.", "glasses")?.receipt?.t).toBe(12);
  expect(borrow("Hand me a knife.", "knives")?.receipt?.t).toBe(12);
  expect(borrow("Hand me a knife.", "forks")?.receipt).toBeNull();
  expect(borrow("Pass me the butter.", "peanut butter")?.receipt).toBeNull();
});

it("retains a later correction and excludes a different household's handling", () => {
  const question = { ...ask, text: "Can I get a bag?" };
  const promise = { ...row(7, "say"), agent: "b", to: "a", text: "Sure, I'll find one." };
  const unrelated = row(9, "leave-item", { agent: "z", item: "bag", place: "other" });
  const failed = row(11, "verb", { agent: "z", verb: "take", place: "other", params: { item: "bag" }, ok: false });
  const correction = { ...promise, tick: 155, text: "Sorry, I couldn't find a bag." };
  expect(audit(question, promise, unrelated, failed, { ...correction, tick: 140, to: "z" }, correction)).toMatchObject([{
    firstAddressBack: { text: promise.text }, laterMentions: [{ text: correction.text, t: 155 }], deposit: null,
    unsuccessfulAttempts: 0, status: "no-recorded-receipt",
  }]);
});
