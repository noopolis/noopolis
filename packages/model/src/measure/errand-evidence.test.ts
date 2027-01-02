import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, evaluateBehaviorPack, observerTimeline, parseBehaviorPack } from "./index.ts";

const at = (tick: number, kind: string, extra: Record<string, unknown> = {}) => ({ tick, agent: "shopper", place: "shop", kind, ...extra });
const bread = at(5, "pick", { item: "bread", price: 3 });
const coffee = at(6, "pick", { item: "coffee", price: 9 });
const action = "pay basket in cash";
const goods = [{ label: "bread", count: 1, unitPrice: 3, reserved: false }, { label: "coffee", count: 1, unitPrice: 9, reserved: false }];
const bill = at(7, "bank", { payment: "pay-1", party: "place:shop", from: "cash", sum: 12, action, basketVersion: 1, goods, item: "bread, coffee" });
const pay = at(7, "verb", { verb: "use", params: { thing: "checkout till", action }, ok: true,
  result: "Paid $12 in cash. You now hold: bread, coffee." });
const sale = [bread, coffee, bill, pay];
const ask = "I could use bread and coffee if you go later.";
const talk = (text = ask, line = "a", tick = 0) => [
  at(tick, "say", { line, agent: "pat", to: "shopper", text, estimatedSpeechSec: 1 }),
  at(tick + 1, "heard", { line, as: "Pat", band: "clear", text }),
  at(tick + 2, "wake", { heardLines: [line], text: "Pat said: “" + text + "”" }),
];
const drop = at(8, "leave-item", { item: "coffee", transferId: "T", count: 1, place: "flat", spot: "door" });
const take = { ...drop, kind: "take", tick: 13, agent: "pat" };
const question = at(9, "say", { agent: "pat", to: "shopper", text: "How much do I owe?" });
const answer = at(11, "say", { to: "pat", text: "Nine, no rush." });
const money = at(17, "hand", { to: "shopper", agent: "pat", item: "cash 9", transferId: "P", count: 9 });
const paid = at(21, "take", { from: "pat", item: "cash 9", transferId: "P", count: 9 });
const record = (worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents: [at(0, "arrive"), ...worldEvents],
  durationSec: 120, simSecondsPerTick: 1 });
const audit = (...events: Record<string, unknown>[]) => auditBehavior(record(events)).review;

it("honors presentation of unmarked products and distinguishes an alternate supplier", () => {
  const alternate = { ...drop, tick: 22, agent: "chris", item: "bread", transferId: "else" };
  const events = [...talk(), at(4, "wake", { heardLines: [], text: "At the till." }), ...sale, drop, take, alternate,
    { ...alternate, tick: 27, kind: "take", agent: "pat" }];
  const result = audit(...events);
  expect(result.shoppingRequests).toHaveLength(0);
  expect(result.groceryMentions).toMatchObject([
    { mention: { from: "pat", stance: "requested" }, item: "bread", atPayment: false, receipt: null, other: { agent: "chris", clock: "00:00:27" } },
    { item: "coffee", atPayment: false, receipt: "00:00:13", other: null },
  ]);
  expect(observerTimeline(record(events)).pairs.some(p => p.label.includes("bought bread"))).toBe(true);
  expect(audit(...talk().slice(0, 2), ...sale).groceryMentions).toHaveLength(0);
  expect(audit(...sale, ...talk(ask, "l", 8)).groceryMentions).toHaveLength(0);
});

it("retains corrections and avoids treating advice against another trip as a request", () => {
  const lines = [...talk(), ...talk("No coffee, please.", "b", 2), ...sale, ...talk("Coffee please.", "c", 8)];
  expect(audit(...lines).groceryMentions[1]).toMatchObject({ mention: { stance: "declined" }, later: { stance: "requested" } });
  for (const words of ["Don't go out just for coffee.", "I'll buy coffee.", "We can get coffee.", "Just got my coffee."]) {
    expect(audit(...talk(words), ...sale).groceryMentions[0]?.mention.stance).toBe("mentioned");
  }
});

it("separates a verified purchase, words, a real receipt, an offer of cash and cash actually taken", () => {
  const events = [...sale, drop, question, answer];
  expect(audit(...events).receivedCosts).toHaveLength(0);
  const received = [...events, take, money];
  expect(audit(...received).receivedCosts).toMatchObject([{ agent: "shopper", recipient: "pat", sum: 9, cash: [],
    items: [{ count: 1, item: "coffee", price: 9 }], question: { clock: "00:00:09" }, nextLine: { text: "Nine, no rush." } }]);
  expect(audit(...received, paid).receivedCosts[0]?.cash).toMatchObject([{ amount: 9, received: "00:00:21" }]);
  expect(audit(...received, { ...paid, count: 8 }).receivedCosts[0]?.cash).toHaveLength(0);
  expect(audit(...received, { ...money, tick: 18 }, paid).receivedCosts[0]?.cash).toHaveLength(0);
  expect(audit(...received, { ...drop, tick: 25 }).receivedCosts).toHaveLength(0);
  expect(audit(bread, coffee, { ...bill, sum: 99 }, pay, drop, take).receivedCosts[0]?.sum).toBeNull();
});

it("preserves uncertainty about both interchangeable lots even after one has left", () => {
  const repeated = { ...bill, goods: [goods[1], { ...goods[1], note: "for Pat" }] };
  const result = auditBehavior(record([repeated, drop, take, { ...drop, tick: 25, transferId: "other" }]));
  expect(result.itemHistory.map(b => b.ambiguous)).toEqual([true, true]);
  expect(result.review.receivedCosts[0]?.sum).toBeNull();
});

it("fails a physically balanced cash transfer when the agent requested a different amount", () => {
  const pack = parseBehaviorPack(`schema: noopolis.behavior-eval.v1
id: custody
name: Custody
rules:
  - { id: cash, name: money, stream: action, category: action, kind: distribution, metric: transfer-integrity, gate: true }
`);
  const take = (item: string) => at(21, "verb", { verb: "take", params: { item }, ok: true, result: "You take cash 9 from Pat." });
  const test = (item: string) => evaluateBehaviorPack(pack, record([money, paid, take(item)])).passed;
  expect(test("cash 9")).toBe(true);
  expect(test("cash")).toBe(true);
  expect(test("29 cash")).toBe(false);
  const other = { ...paid, item: "cash 20", count: 20, transferId: "T" };
  expect(auditBehavior(record([money, paid, take("cash 9"), other, take("cash 20")])).transfers.cash.records).toHaveLength(2);
  const missing = auditBehavior(record([money, take("cash 9")])).transfers.cash;
  expect(missing).toMatchObject({ records: [], errors: [], unknown: 1 });
  expect(auditBehavior(record([{ ...money, count: 10 }])).transfers.cash.errors).toHaveLength(1);
});

it("keeps a verified expense when the buyer retrieves the deposit before a direct handoff", () => {
  const back = { ...take, agent: "shopper" };
  const offer = { ...drop, tick: 20, kind: "hand", to: "pat", transferId: "coffee-handoff" };
  const pickup = { ...offer, tick: 23, kind: "take", agent: "pat", from: "shopper", to: "" };
  const history = [...sale, drop, back, offer];
  expect(audit(...history).receivedCosts).toEqual([]);
  expect(audit(...history, pickup).receivedCosts).toMatchObject([
    { agent: "shopper", recipient: "pat", clock: "00:00:20", sum: 9, items: [{ item: "coffee", receivedAt: "00:00:23" }] },
  ]);
  expect(audit(...history, { ...pickup, transferId: "other" }).receivedCosts).toEqual([]);
});

it("follows a repeated grocery through the handoff decision to another person's pantry", () => {
  const repeat = at(2, "say", { to: "pat", text: "Coffee, got it." });
  const give = at(14, "hand", { item: "coffee", to: "sam", transferId: "give", place: "flat" });
  const accept = { ...give, tick: 15, kind: "take", agent: "sam", from: "shopper", to: "" };
  const store = at(30, "unpacked", { agent: "sam", place: "flat", goods: [goods[1]] });
  const events = [...talk(), repeat, ...sale, drop, { ...take, agent: "shopper" },
    at(13, "wake", { text: "Your hands are full." }), give, accept, store];
  const row = audit(...events).groceryMentions[1];
  expect(row).toMatchObject({ atPayment: true, echo: { text: "Coffee, got it.", t: 2 }, receipt: null,
    routes: [{ count: 1, release: { kind: "hand", t: 14, to: "sam", quoted: false },
      last: { kind: "unpacked", t: 30, agent: "sam", place: "flat" } }] });
  expect(observerTimeline(record(events)).pairs).toContainEqual(expect.objectContaining({
    label: expect.stringContaining("unpacked by sam"), last: expect.objectContaining({ clock: "00:00:30" }),
  }));
  const pending = audit(...talk(), ...sale, drop).groceryMentions[1];
  expect(pending).toMatchObject({ echo: null, receipt: null, routes: [{ last: { kind: "deposited" } }] });
  expect(audit(...talk(), ...sale, give).groceryMentions[1]?.routes).toMatchObject([{ release: null, last: { kind: "purchased" } }]);
});

it("links separate transactions through common participants without assigning ambiguous units", () => {
  const other = at(11, "bank", { agent: "pat", action, goods: [goods[1]] });
  const offer = at(3, "say", { line: "b", to: "pat", text: "Coffee too?", estimatedSpeechSec: 1 });
  const hearing = at(4, "heard", { line: "b", agent: "pat", as: "Lee", text: "Coffee too?", band: "clear" });
  const seen = at(5, "wake", { agent: "pat", heardLines: ["b"], text: "Lee said: “Coffee too?”" });
  const more = { ...bill, tick: 12, goods: [goods[1]] };
  const r = audit(...talk(), offer, hearing, seen, ...sale, other, more, { ...drop, tick: 14 }).groceryMentions;
  expect(r[1]).toMatchObject({ ambiguous: true, routes: [], related: [{ agent: "pat", t: 11 }, { agent: "shopper", t: 12 }] });
  expect(r[0]?.related).toEqual([]);
  expect(r[3]?.routes).toEqual([]);
});
