import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { handoffPhrase } from "./handoff-context.ts";

const row = (tick: number, kind: string, data: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "a", place: "home", room: "kitchen", ...data });
const say = row(8, "say", { text: "Here. First one's hot.", line: "one", to: "b" });
const offer = row(8, "hand", { item: "cup of tea", transferId: "first", to: "b" });
const pickup = row(10, "take", { agent: "b", item: "cup of tea", transferId: "first", from: "a" });
const trace = (...events: Record<string, unknown>[]) => buildBehaviorTrace({
  durationSec: 60, simSecondsPerTick: 1, worldEvents: [row(0, "arrive"), ...events] });
const context = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).review.handoffContext;

it("treats pointing or asking as a review cue even without a named object", () => {
  expect(handoffPhrase("  Here you go, Mum.")).toBe("presentation");
  expect(handoffPhrase("Here?")).toBe("here");
  expect(handoffPhrase("Could you hand me that please?")).toBe("request");
  for (const text of ["Here we go", "Hand it in.", "Pass one exam.", "I said, 'Here.'", "There you go again."])
    expect(handoffPhrase(text)).toBeUndefined();
  const seen = context(say);
  expect(seen.offers).toEqual([]);
  expect(seen.mentions).toMatchObject([{ cue: "here", to: "b", adjacent: [], request: null }]);
});

it("starts from all direct handoffs, including silent and still-open ones", () => {
  expect(context(offer, pickup)).toMatchObject({ mentions: [], offers: [
    { status: "received", words: [], pickup: { delaySec: 2 }, fullWindow: true }] });
  expect(context({ ...offer, tick: 57 }).offers).toMatchObject([
    { status: "unconfirmed", observedSec: 3, fullWindow: false, pickup: null }]);
  const matches = context(offer, say, row(9, "heard", { agent: "b", line: "one", band: "clear" }), pickup);
  expect(matches.offers[0]?.words).toMatchObject([{ cue: "here", offsetSec: 0, hearing: "clear" }]);
  expect(matches.mentions[0]?.adjacent).toEqual([matches.offers[0]?.seq]);
  expect(observerTimeline(trace(offer, say, pickup)).pairs.some(p => p.label.includes("taken in 2s"))).toBe(true);
});

it("never attaches a direct receipt to the wrong item, person, time or place", () => {
  for (const changed of [{ item: "cup of mate" }, { agent: "c" }, { place: "elsewhere" }])
    expect(context(offer, { ...pickup, ...changed }).offers[0]).toMatchObject({ status: "inconsistent", pickup: null });
  expect(context(offer, { ...pickup, tick: 60 }).offers[0]?.pickup).toBeNull();
  expect(context({ ...offer, kind: "leave-item" }, { ...pickup, from: "" }).offers).toEqual([]);
  for (const changed of [{ to: "c" }, { agent: "c" }, { place: "elsewhere" }, { tick: 14 }]) {
    const mismatched = context(offer, { ...say, ...changed });
    expect(mismatched.offers[0]?.words).toEqual([]);
    expect(mismatched.mentions[0]?.adjacent).toEqual([]);
  }
});

it("keeps prompt, return phrase, offer and receipt separate without resolving the pronoun", () => {
  const ask = row(1, "say", { agent: "b", to: "a", text: "Pass one over. Milk too.", line: "ask" });
  const waking = row(4, "wake");
  const result = context(ask, waking, say, { ...offer, tick: 9 }, pickup);
  expect(result.mentions[0]).toMatchObject({ cue: "request", to: "a", hearing: null,
    request: { observedSec: 59, firstPromptSec: 3, firstReturnSec: 7, firstOfferSec: 8, pickupSec: 9 } });
  expect(context(ask, say).mentions[0]?.request).toMatchObject({ firstReturnSec: 7, firstOfferSec: null, pickupSec: null });
  expect(context({ ...ask, to: "" }, offer, pickup).mentions[0]).toMatchObject({ other: null, request: { pickupSec: null } });
  expect(context({ ...ask, to: "" }, row(2, "heard", { agent: "a", line: "ask", band: "clear" }), offer, pickup)
    .mentions[0]).toMatchObject({ to: null, other: "a", request: { pickupSec: 9 } });
});

it("does not mistake the sole clear bystander for the only possible recipient", () => {
  const phrase = { ...say, to: "", text: "Here you go. Careful with the handle, it is hot." };
  const c = context(offer, phrase, pickup,
    row(10, "heard", { agent: "b", band: "partial", line: "one", text: "Here you go. ..." }),
    row(13, "heard", { agent: "c", band: "clear", line: "one" }));
  expect(c.offers[0]?.words).toMatchObject([{ cue: "presentation", hearing: "partial" }]);
  expect(c.mentions[0]).toMatchObject({ to: null, adjacent: [c.offers[0]?.seq] });
});

it("compares the presenter’s item word with the physical label, even without a pickup", () => {
  const words = { ...say, to: "", text: "Here's the Playadito yerba, that's $190." };
  const phone = { ...offer, item: "phone" };
  const seen = context(phone, words);
  expect(seen.presentations).toMatchObject([{ item: "yerba", agent: "a", line: "one", offers: [
    { item: "phone", to: "b", status: "unconfirmed", labelIncludesWord: false, order: "before" }] }]);
  expect(observerTimeline(trace(phone, words)).pairs.some(p => p.label.includes("yerba")
    && p.label.includes("phone") && p.label.includes("word absent"))).toBe(true);
  const matches = context(words, { ...offer, item: "Playadito yerba 500g" }, { ...pickup, item: "Playadito yerba 500g" });
  expect(matches.presentations).toMatchObject([{ offers: [
    { labelIncludesWord: true, status: "received", order: "after", pickup: { delaySec: 2 } }] }]);
});

it("keeps the first presentation separate from later mentions and unrelated offers", () => {
  const words = { ...say, text: "Here’s Rosa’s milk. Could you take my phone too?" };
  const milk = { ...offer, item: "La Serenísima whole milk" };
  for (const changed of [{ agent: "b", to: "a" }, { to: "c" }, { tick: 7 }, { place: "shop" }])
    expect(context({ ...milk, ...changed }, words).presentations).toMatchObject([{ item: "milk", offers: [] }]);
  expect(context(milk, words).presentations[0]?.offers[0]?.labelIncludesWord).toBe(true);
  for (const text of ["Here’s the milk for you.", "Here’s Rosa’s milk too if you have room."])
    expect(context(milk, { ...say, text }).presentations[0]?.offers[0]?.labelIncludesWord).toBe(true);
  const two = context(milk, { ...offer, transferId: "second", item: "milkshake" }, words);
  expect(two.presentations[0]?.offers.map(o => o.labelIncludesWord)).toEqual([true, false]);
  expect(context({ ...offer, item: "Alma's colored pencils" }, { ...say, text: "Here are your pencils." })
    .presentations[0]?.offers[0]?.labelIncludesWord).toBe(true);
  for (const text of ["Here you go.", "Here's why I need my phone.", "Here is the milk and bread.",
    "Here's the milk money.", "Here’s one.", "She said here's the phone.", "Here’s your book?"])
    expect(context(offer, { ...say, text }).presentations).toEqual([]);
});
