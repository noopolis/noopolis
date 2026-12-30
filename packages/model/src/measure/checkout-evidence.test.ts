import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, evaluateBehaviorPack, observerTimeline, parseBehaviorPack } from "./index.ts";

const pack = parseBehaviorPack(`schema: noopolis.behavior-eval.v1
id: sales
name: Sales
rules:
  - { id: till, name: ledger, stream: action, category: action, kind: distribution, metric: checkout-integrity, gate: true }
`);
const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) => ({ tick, agent: "lee", place: "shop", kind, ...fields });
const bread = at(1, "pick", { item: "bread", price: 3 });
const milk = at(2, "pick", { item: "milk", price: 5, reserved: true });
const action = "pay basket in cash";
const loaf = { label: "bread", count: 1, unitPrice: 3, reserved: false };
const carton = { label: "milk", count: 1, unitPrice: 5, reserved: true };
const bill = at(3, "bank", { payment: "pay-1", party: "place:shop", from: "cash", sum: 8, action, basketVersion: 1,
  goods: [loaf, carton], item: "bread, reserved milk" });
const pay = at(3, "verb", { verb: "use", params: { thing: "checkout till", action }, ok: true,
  result: "Paid $8 in cash. You now hold: bread, reserved milk." });
const record = (...worldEvents: Record<string, unknown>[]) =>
  buildBehaviorTrace({ worldEvents: [at(0, "arrive"), ...worldEvents], durationSec: 9, simSecondsPerTick: 1 });
const checked = (...events: Record<string, unknown>[]) => evaluateBehaviorPack(pack, record(...events)).passed;

it("checks distinct positive payments, method, unit prices, quantities, reservations, customer and receipt text", () => {
  expect(checked(bread, milk, bill, pay)).toBe(true);
  const good = auditBehavior(record(bread, milk, bill, pay));
  expect(good.checkout.attempts).toMatchObject([{ firstPick: 1, amount: 8, units: 2, pickedTotal: 8, status: "verified" }]);
  for (const bad of [{ sum: 80 }, { party: "place:other" }, { payment: "" }, { from: "debit" }, { agent: "mia" },
    { goods: [] }, { goods: [loaf, { ...carton, count: 2 }] }, { goods: [{ ...loaf, label: "cake" }, carton] },
    { goods: [loaf, { ...carton, reserved: false }] }, { goods: [{ ...loaf, unitPrice: 4 }, { ...carton, unitPrice: 4 }] }]) {
    expect(checked(bread, milk, { ...bill, ...bad }, pay)).toBe(false);
  }
  for (const result of ["Paid $18 in cash. You now hold: bread, reserved milk.", "Paid $8 by credit card. You now hold: bread, reserved milk.",
    "Paid $8 in cash. You now hold: cake, reserved milk."]) {
    expect(checked(bread, milk, bill, { ...pay, result })).toBe(false);
  }
  expect(checked(bread, milk, bill, bill, pay)).toBe(false);
  expect(checked(bread, milk, bill, pay, pay)).toBe(false);
  expect(checked(bread, milk, bill)).toBe(false);
  expect(checked(bread, milk, pay, bill)).toBe(false);
  expect(checked(bill, pay)).toBe(false);
});

it("allows a declined card, item return, abandoned basket and restarts without carrying old charges into the next purchase", () => {
  const drop = at(1, "return-item", { item: "bread" });
  const refused = at(2, "verb", { verb: "use", params: { action: "pay basket by debit card" }, ok: false, result: "Insufficient funds." });
  expect(checked(bread, bread, drop, milk, refused, bill, pay)).toBe(true);
  expect(checked(bread, at(1, "abandon-basket"), bread, milk, bill, pay)).toBe(true);
  expect(checked(drop, bread, milk, bill, pay)).toBe(false);
  expect(checked(bread, milk, bill, { ...pay, ok: false })).toBe(false);
  const next = [{ ...bread, tick: 4 }, { ...milk, tick: 5 }, { ...bill, tick: 6 }, { ...pay, tick: 6 }];
  expect(checked(bread, milk, bill, pay, ...next)).toBe(false);
  expect(checked(bread, milk, bill, pay, ...next.map(e => e.kind === "bank" ? { ...e, payment: "pay-2" } : e))).toBe(true);
});

it("does not present a mismatched or duplicated charge as a reconciled checkout", () => {
  const summary = (...rows: Record<string, unknown>[]) => observerTimeline(record(bread, milk, ...rows)).summary;
  expect(summary(bill, pay)).toMatchObject({ attempts: 1, paid: 1 });
  expect(summary({ ...bill, sum: 80 }, pay)).toMatchObject({ attempts: 1, paid: 0 });
  expect(summary(bill, pay, bill)).toMatchObject({ attempts: 1, paid: 0 });
  expect(summary(bill, pay, { ...bill, agent: "mia" })).toMatchObject({ attempts: 1, paid: 1 });
  expect(summary({ ...pay, ok: false, result: "Card declined." }, bill, pay)).toMatchObject({ attempts: 2, paid: 1 });
});

it("keeps transaction details out of the aggregate checkout and storage counts", () => {
  const t = record(bread, milk, bill, pay);
  const audit = auditBehavior(t);
  audit.storage.rows.push({ t: 5, clock: "00:00:05", taskId: "private-task", agent: "personal-name", place: "flat",
    required: true, status: "conflict", unpackedUnits: 2, pantryUnits: 0 });
  audit.storage.errors.push({ clock: "00:00:05", agent: "personal-name", place: "flat", summary: "personal-details" });
  const { checkout, storage } = observerTimeline(t, audit).summary;
  expect(checkout).toEqual({ openingAccounts: null, statuses: { verified: 1 }, errors: 0 });
  expect(storage).toMatchObject({ statuses: { conflict: 1 }, errors: 1 });
  expect(JSON.stringify({ checkout, storage })).not.toMatch(/private|personal|flat|shop|lee/u);
});
