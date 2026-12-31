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

const till = position(0, 9, "checkout"), other = { ...till, agent: "mia" };
const atTill = at(5, "wake", { room: "checkout" });
const delayed = at(8, "wake", { room: "checkout", timing: { source: "routine", delaySec: 2, lateSec: 1 } });
const peerPicks = [bread, milk].map(p => ({ ...p, agent: "mia" }));
const peerSale = [{ ...bill, agent: "mia", tick: 7, payment: "pay-2" }, { ...pay, agent: "mia", tick: 7 }] as const;
const observed = (trace: ReturnType<typeof spanTrace>) => auditBehavior(trace).review.checkoutWindows[0]?.afterWait;

it("separates another shopper at the till from a sale during the pause, and a wait from the scheduled delay", () => {
  const before = [bread, milk, ...peerPicks].sort((a, b) => a.tick - b.tick);
  const start = [...before, bill, pay, atTill, wait];
  const trace = spanTrace([till, other], ...start, ...peerSale, delayed);
  expect(observed(trace)).toEqual([{ earlier: 5, t: 8, clock: "00:00:05", seconds: 3, source: "routine",
    delaySec: 2, lateSec: 1, specified: false, priorClock: false, otherShoppers: 1, salesDuring: 1 }]);
  expect(observerTimeline(trace).pairs.find(p => p.label.includes("waited at checkout"))?.last.clock).toBe("00:00:08");
  for (const away of [{ ...other, sleeping: true }, { ...other, room: "aisle 1" }, { ...other, begin: 6 },
    { ...other, begin: 3 }, { ...other, place: "bakery" }]) {
    expect(observed(spanTrace([till, away], ...start, ...peerSale, delayed))).toMatchObject([{ otherShoppers: 0, salesDuring: 1 }]);
  }
  const otherTrip = at(4, "arrive", { agent: "mia" });
  expect(observed(spanTrace([till, other], ...before, bill, pay, otherTrip, atTill, wait, delayed))).toMatchObject([{ otherShoppers: 0, salesDuring: 0 }]);
  const corrupted = [{ ...peerSale[0], sum: 3 }, peerSale[1]];
  expect(observed(spanTrace([till, other], ...start, ...corrupted, delayed))).toMatchObject([{ otherShoppers: 1, salesDuring: 0 }]);
});

it("retains specified waits without revealing their words, and distinguishes incomplete or ambiguous observations", () => {
  const paid = [bread, milk, bill, pay];
  const privateWait = { ...wait, params: { for: "private name" } };
  const trace = spanTrace([till, other], ...paid, { ...atTill, waitClock: "09:00" }, privateWait, at(8, "wake"));
  expect(observed(trace)).toMatchObject([{ source: "unknown", specified: true, priorClock: true, otherShoppers: 0, delaySec: null, lateSec: null }]);
  expect(JSON.stringify(observerTimeline(trace))).not.toContain("private name");
  for (const rest of [[atTill, wait], [wait, atTill, delayed], [atTill, wait, wait, delayed], [atTill, { ...wait, ok: false }, delayed],
    [atTill, at(5, "verb", { verb: "wait" }), delayed], [atTill, wait, at(6, "go"), delayed]]) {
    expect(observed(spanTrace([till], ...paid, ...rest))).toEqual([]);
  }
  const gap = [position(0, 6, "checkout"), position(7, 9, "checkout")];
  for (const spans of [gap, [{ ...till, activity: "reading" }], [{ ...till, room: "aisle 1" }]]) {
    expect(observed(spanTrace(spans, ...paid, atTill, wait, delayed))).toEqual([]);
  }
});

it("distinguishes who put an item in a basket even when the bill balances", () => {
  const take = at(1, "verb", { verb: "take", params: { item: "bread" }, ok: true, result: "You put bread ($3) in your basket (basket total: $3)." });
  const release = at(2, "verb", { agent: "max", verb: "use", ok: true,
    params: { thing: "checkout till", action: "release reserved milk to Lee" },
    result: "You hand reserved milk to Lee at checkout ($8 basket total)." });
  const run = record(bread, take, milk, release, bill, pay);
  const result = auditBehavior(run).checkout;
  expect(result.attempts[0]?.status).toBe("verified");
  expect(result.selections).toMatchObject([
    { agent: "lee", item: "bread", by: "lee", source: "shopper" },
    { agent: "lee", item: "milk", by: "max", source: "release" },
  ]);
  const timeline = observerTimeline(run);
  expect(timeline.summary.continuity.basketSelections).toMatchObject({ shopper: 1, release: 1, unknown: 0 });
  expect(timeline.pairs.some(p => p.label.includes("max added milk to lee"))).toBe(true);
  const collect = at(2, "verb", { verb: "use", ok: true, params: { thing: "checkout till", action: "collect reserved milk" },
    result: "You put reserved milk in your basket ($5 total)." });
  expect(auditBehavior(record(milk, collect)).checkout.selections[0]?.source).toBe("shopper");
  for (const fields of [{ ok: false }, { ok: undefined }, { agent: "max" }, { place: "different" }, { tick: 3 },
    { result: "You put reserved milk chocolate in your basket ($5 total)." }, { verb: "read" }]) {
    expect(auditBehavior(record(milk, { ...collect, ...fields })).checkout.selections[0]?.source).toBe("unknown");
  }
  expect(auditBehavior(record(milk, at(2, "wake"), collect)).checkout.selections[0]?.source).toBe("unknown");
});
