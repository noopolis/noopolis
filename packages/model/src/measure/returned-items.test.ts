import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const hand = { agent: "a", kind: "hand", item: "sketchbook", count: 1, to: "b", tick: 3, transferId: "ab" };
const accept = { agent: "b", kind: "take", item: "sketchbook", count: 1, from: "a", tick: 4, transferId: "ab" };
const back = { ...hand, tick: 30, agent: "b", to: "a", transferId: "ba" };
const receive = { ...accept, tick: 32, agent: "a", from: "b", transferId: "ba" };
const offer = { agent: "b", to: "a", kind: "say", line: "q", tick: 31, text: "Ready for the fair?" };
const yes = { agent: "a", to: "b", kind: "say", line: "r", tick: 33, text: "It's finished." };
const heard = { agent: "a", kind: "heard", line: "q", band: "clear", tick: 31, as: "Ben" };
const saw = { agent: "a", kind: "wake", heardLines: ["q"], tick: 33, text: "Ben said: “Ready for the fair?”" };
const said = { agent: "b", kind: "heard", line: "r", band: "clear", tick: 33, as: "Ana" };
const prompt = { agent: "b", kind: "wake", heardLines: ["r"], tick: 34, text: "Ana said: “It's finished.”" };
const later = { agent: "b", kind: "wake", tick: 340, text: "Home" };
const tryAgain = { ...offer, line: "next", tick: 340, text: "Want to start on the poster?" };
const response = { ...yes, line: "again", tick: 345, text: "Already done!" };
const rows = [hand, accept, back, offer, heard, receive, saw, yes, said, prompt, later, tryAgain, response];
const trace = (events = rows) => buildBehaviorTrace({ worldEvents: events.map(e => ({ ...e, place: "here", room: "kitchen" })),
  simSecondsPerTick: 1, durationSec: 400 });
const audit = (events = rows) => auditBehavior(trace(events)).review.returnedItems;

it("connects a later apparent correction to the exchange at a confirmed return of a similarly named item", () => {
  expect(audit()).toMatchObject({ received: 2, pairs: [{ itemId: null, earlier: 3, question: "q", answer: "r",
    presented: "00:00:34", later: [{ t: 340, correction: true, both: false, response: { line: "again" } }] }] });
  expect(observerTimeline(trace()).pairs.some(r => r.label.includes("possible correction about starting"))).toBe(true);
  const now = rows.map(e => e === later ? { ...later, text: offer.text + " " + yes.text } : e);
  expect(audit(now).pairs[0]?.later[0]?.both).toBe(true);
});

it("requires receipts in both directions and never joins two different copies", () => {
  for (const e of [hand, accept, back, receive]) expect(audit(rows.filter(r => r !== e)).pairs).toEqual([]);
  const two = rows.map(e => e === hand || e === accept ? { ...e, itemId: "one" }
    : e === back || e === receive ? { ...e, itemId: "two" } : e);
  expect(audit(two).pairs).toEqual([]);
  expect(audit(two.map(e => "itemId" in e ? { ...e, itemId: "one" } : e)).pairs[0]?.itemId).toBe("one");
});

it("does not infer an answer from adjacency, a missing prompt, a third person or a late response", () => {
  for (const e of [heard, saw, said, prompt]) expect(audit(rows.filter(r => r !== e)).pairs[0]?.later).toEqual([]);
  expect(audit(rows.map(e => e === tryAgain ? { ...tryAgain, to: "c" } : e)).pairs[0]?.later).toEqual([]);
  expect(audit(rows.map(e => e === response ? { ...response, tick: 371 } : e)).pairs[0]?.later[0]?.correction).toBe(false);
});
