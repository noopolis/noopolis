import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

type Fields = Record<string, unknown>;
const at = (tick: number, agent: string, kind: string, fields: Fields) => ({ tick, agent, kind, place: "flat", room: "kitchen", ...fields });
const ask = "Want me to grab more flour while I'm out? Coffee too?";
const answer = "Yeah, both.";
function exchange(question = ask, response = answer) {
  return [
    at(2, "shopper", "say", { text: question, to: "partner", line: "ask" }),
    at(3, "partner", "heard", { line: "ask", band: "clear", as: "Alex" }),
    at(4, "partner", "wake", { heardLines: ["ask"], text: "Alex said: “" + question + "”" }),
    at(4, "partner", "say", { text: response, to: "shopper", line: "reply" }),
    at(5, "shopper", "heard", { line: "reply", band: "clear", as: "Pat" }),
    at(6, "shopper", "wake", { heardLines: ["reply"], text: "Pat said: “" + response + "”" }),
  ];
}
function basket(t: number, label: string, charged = 8) {
  const action = "pay basket in cash", sale = { place: "shop" };
  return [
    at(t - 1, "shopper", "pick", { ...sale, item: label, price: 8 }),
    at(t, "shopper", "bank", { ...sale, action, payment: "charge" + t, from: "cash", party: "place:shop", item: label, sum: charged,
      goods: [{ label, count: 1, unitPrice: 8, reserved: false }], basketVersion: 1 }),
    at(t, "shopper", "verb", { ...sale, ok: true, verb: "use", params: { thing: "checkout till", action }, result: "Paid $8 in cash. You now hold: " + label + "." }),
  ];
}
const flour = basket(11, "Pureza flour"), coffee = basket(21, "ground coffee");
const trace = (events: Fields[]) => buildBehaviorTrace({ worldEvents: [at(0, "shopper", "arrive", {}), ...events], simSecondsPerTick: 1, durationSec: 50 });
const rows = (...events: Fields[]) => auditBehavior(trace(events)).review.shoppingFollowup;
const accepted = (...events: Fields[]) => rows(...events).filter(r => r.via === "affirmed-offer");

it("starts at the returned answer and can show an unbought item, a later purchase or an unfinished errand", () => {
  const events = [...exchange(), ...flour, ...coffee];
  expect(rows(...events)).toMatchObject([
    { agent: "shopper", from: "partner", earlier: 6, via: "affirmed-offer", product: "flour", status: "listed", picked: "00:00:10" },
    { agent: "shopper", product: "coffee", status: "absent-from-basket", picked: null, laterPurchase: "00:00:21" },
  ]);
  expect(observerTimeline(trace(events)).pairs.some(r => r.label.includes("coffee") && r.label.includes("absent-from-basket"))).toBe(true);
  expect(accepted(...exchange()).every(r => r.status === "no-checkout-seen" && r.cutoff)).toBe(true);
  expect(accepted(...exchange(), ...basket(11, "flour", 4)).every(r => r.status === "uncertain-basket")).toBe(true);
  expect(accepted(...exchange(), ...flour.map(e => ({ ...e, agent: "partner" })))[0]?.status).toBe("no-checkout-seen");
  expect(accepted(...exchange(), ...basket(11, "flour").map(e => e.kind === "bank" ? { ...e, goods: undefined } : e))[0]?.status).toBe("uncertain-basket");
});

it("requires both prompts and a clear answer to an offer, without resolving alternatives or competing instructions", () => {
  for (const i of [1, 2, 4, 5]) expect(accepted(...exchange().filter((_, j) => i !== j), ...flour)).toEqual([]);
  for (const words of ["Yeah", "No, thanks.", "Both? No, just flour.", "Sure, if there's money.", "Thanks."])
    expect(accepted(...exchange(ask, words), ...flour)).toEqual([]);
  for (const text of ["Should I grab flour or coffee?", "Want me to get coffee and sugar and flour?", "Flour and coffee?", "Want me to get coffee?"])
    expect(accepted(...exchange(text), ...flour)).toEqual([]);
  expect(accepted(...exchange("Should I grab flour?", "Yes, please."), ...flour)[0]?.status).toBe("listed");
});

it("distinguishes a request from groceries someone has, a kitchen instruction or a question directed at the person offering", () => {
  const need = "Need anything at the store?";
  expect(rows(...exchange(need, "Whole milk, just one. I have bread."), ...basket(11, "milk"))).toMatchObject([{ product: "milk", status: "listed" }]);
  for (const text of ["I have bread.", "If Sam sees flour, I would take it.", "You go start the bread.", "Want me to grab milk?"])
    expect(rows(...exchange(need, text), ...flour), text).toEqual([]);
  const decline = exchange("Need anything?", "No bread, please.").slice(3).map(e => ({ ...e, tick: e.tick + 4,
    ...(e.kind === "wake" ? { heardLines: ["change"] } : { line: "change" }) }));
  expect(rows(...exchange(need, "Bread."), ...decline, ...flour)).toMatchObject([{ product: "bread", declined: "00:00:10" }]);
});

const variants = (...events: Fields[]) => auditBehavior(trace(events)).review.shoppingVariants;
const requested = exchange("Need anything from the shop?", "Grab flour, please.").slice(3).map(e =>
  ({ ...e, tick: e.tick - 4, ...(e.kind === "wake" ? { heardLines: ["list"] } : { line: "list" }) }));

it("finds a repeated grade in a verified clarification even when the product family matched", () => {
  const question = "Apples or something else? And 000 flour?";
  const answer = "Apples or pears. And 000, yeah.";
  const both = exchange(question, answer), receipt = basket(11, "Pureza 0000 flour");
  const all = [...requested, ...both, ...receipt];
  expect(rows(...all)).toContainEqual(expect.objectContaining({ product: "flour", status: "listed" }));
  expect(variants(...all)).toMatchObject([{ product: "flour", expected: "000", actual: ["0000"], status: "different",
    earlier: 6, t: 11, question: "ask", reply: "reply", via: "repeated-detail" }]);
  expect(observerTimeline(trace(all)).pairs.some(row => row.label.includes("000 flour") && row.label.includes("different"))).toBe(true);
  for (const i of [1, 2, 4, 5])
    expect(variants(...requested, ...both.filter((_, j) => i !== j), ...receipt)).toEqual([]);
  expect(variants(...both, ...receipt)).toEqual([]);
  for (const words of ["000?", "Not 000, thanks.", "Maybe.", "0000, yeah.", "000 or 0000, please.", "000, if available."])
    expect(variants(...requested, ...exchange(question, words), ...receipt), words).toEqual([]);
  for (const words of ["000 or 0000 flour?", "Do you mean 1,000 flour?", "$000 flour?", "Not 000 flour?"])
    expect(variants(...requested, ...exchange(words, answer), ...receipt), words).toEqual([]);
});

it("keeps an unknown label, a later refusal, a match and an inconsistent receipt distinct", () => {
  const need = exchange("What do you need?", "Get whole milk.");
  const later = exchange("Milk?", "No milk.").slice(3).map(e => ({ ...e, tick: e.tick + 3,
    ...(e.kind === "wake" ? { heardLines: ["later"] } : { line: "later" }) }));
  expect(variants(...need, ...basket(11, "House milk"))[0]).toMatchObject({ status: "unspecified", actual: [null] });
  expect(variants(...need, ...basket(11, "Whole milk"))[0]).toMatchObject({ status: "matches", expected: "whole" });
  expect(variants(...need, ...basket(11, "Skimmed milk"))[0]).toMatchObject({ status: "different", actual: ["skim"] });
  expect(variants(...need, ...later, ...basket(11, "Skim milk"))[0]).toMatchObject({ status: "revisit", later: "00:00:09" });
  expect(variants(...need, ...basket(11, "Skim milk", 3))).toEqual([]);
  expect(variants(...need, ...basket(11, "milk").map(e => ({ ...e, agent: "other" })))).toEqual([]);
  expect(variants(...need, ...coffee)).toEqual([]);
  expect(variants(...need, ...basket(11, "milk").map(e => e.kind === "bank" ? { ...e, goods: undefined } : e))).toEqual([]);
});
