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
    required: true, status: "conflict", unpackedUnits: 2, pantryUnits: 0, expectedUnits: 12,
    conversions: [{ label: "private-item", packages: 2, expected: 12, credited: 0 }] });
  audit.storage.errors.push({ t: 5, clock: "00:00:05", agent: "personal-name", place: "flat", summary: "personal-details" });
  const { checkout, storage } = observerTimeline(t, audit).summary;
  expect(checkout).toEqual({ openingAccounts: null, statuses: { verified: 1 }, errors: 0 });
  expect(storage).toMatchObject({ statuses: { conflict: 1 }, errors: 1 });
  expect(JSON.stringify({ checkout, storage })).not.toMatch(/private|personal|flat|shop|lee/u);
});

const position = (begin: number, end: number, room: string, place = "shop") =>
  ({ agent: "lee", begin, end, place, room, activity: place ? "" : "walking", taskId: "", sleeping: false });
const spanTrace = (spans: ReturnType<typeof position>[], ...events: Record<string, unknown>[]) =>
  ({ ...record(...events), body: { frames: 9, spans } });
const wait = at(5, "verb", { ok: true, verb: "wait" });
const ask = at(5, "wake", { room: "aisle 1" });

it("links paid visits to actual counter time, a step outside, a route choice and the first frame leaving", () => {
  const trace = spanTrace([position(0, 4, "checkout"), position(4, 8, "outside"), position(8, 9, "", "")],
    bread, milk, at(3, "wake"), bill, pay, at(4, "spot", { spot: "outside" }), ask, wait, at(7, "go", { place: "flat" }));
  const audit = auditBehavior(trace);
  expect(audit.review.checkoutWindows).toMatchObject([{ phase: "paid", agent: "lee", t: 3, nextPromptSec: 2,
    observedSec: 5, firstOutsideSec: 1, outsideSec: 4, atTillSec: 1, prompts: 1, waits: 1, routeAfterSec: 4, stop: "left-site" }]);
  expect(observerTimeline(trace, audit).pairs.find(p => p.label.includes("after paying"))?.last.clock).toBe("00:00:07");
});

it("tracks an aisle detour with shopping evidence, including the decision to return and no later prompt", () => {
  const places = [position(0, 3, "checkout"), position(3, 8, "aisle 1"), position(8, 9, "checkout")];
  const actions = [at(3, "spot", { spot: "aisle 1" }), ask, wait, at(8, "wake"), at(8, "spot", { spot: "checkout" }), at(8, "wake")];
  expect(auditBehavior(spanTrace(places, ...actions)).review.checkoutWindows).toEqual([]);
  expect(auditBehavior(spanTrace(places, bread, ...actions)).review.checkoutWindows).toMatchObject([
    { phase: "stepped-back", stop: "returned-to-till", waits: 1, prompts: 2, nextPromptSec: 2, observedSec: 5,
      longestWithoutPromptSec: 3, goodsActions: 0, routeAfterSec: null }]);
  expect(auditBehavior(spanTrace(places, bread, at(2, "arrive"), ...actions)).review.checkoutWindows).toEqual([]);
});

it("stops a paid visit at the first missing frame, cutoff or later payment, and excludes conflicting charges", () => {
  const here = position(0, 9, "checkout");
  const gap = spanTrace([position(0, 4, "checkout"), position(5, 9, "outside")], bread, milk, bill, pay, ask, wait);
  expect(auditBehavior(gap).review.checkoutWindows).toMatchObject([
    { observedSec: 1, stop: "missing-body", outsideSec: 0, prompts: 0, waits: 0 }]);
  expect(auditBehavior(spanTrace([here], bread, milk, bill, pay)).review.checkoutWindows).toMatchObject([
    { observedSec: 6, atTillSec: 6, stop: "recording-ended", nextPromptSec: null }]);
  const second = spanTrace([here], bread, milk, bill, pay, { ...bread, tick: 4 }, { ...milk, tick: 5 },
    { ...bill, tick: 6, payment: "pay-2" }, { ...pay, tick: 6 });
  expect(auditBehavior(second).review.checkoutWindows).toMatchObject([
    { observedSec: 3, stop: "next-payment" }, { observedSec: 3, stop: "recording-ended" }]);
  expect(auditBehavior(spanTrace([here], bread, milk, { ...bill, sum: 5 }, pay)).review.checkoutWindows).toEqual([]);
});
