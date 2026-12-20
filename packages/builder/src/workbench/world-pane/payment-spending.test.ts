import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { Payment } from "@noopolis/model";
import { SpendingLedger, type PaymentsPage } from "./payment-spending.ts";

// Payments in the documented shape, for tests only.
const pay = (n: number, over: Partial<Payment> = {}): Payment => ({ id: `pay-${n}`, session: 0, tick: n * 10, minute: 420 + n * 30, time: "07:00", place: "brewed", buyer: "ana", seller: "place:brewed", amount: 4, method: "debit", sellerBalance: 4 * n, buyerBalance: 50 - 4 * n, ...over });
const page = (payments: Payment[], over: Partial<PaymentsPage> = {}): PaymentsPage => ({ run: "r1", banking: true, payments, next: payments.length, session: payments.reduce((n, p) => Math.max(n, p.session), 0), ...over });

describe("spending", () => {
  test("totals by place and hour equal the raw payments, across pages and repeated reads", () => {
    const ledger = new SpendingLedger();
    const raw = [pay(1), pay(2, { place: "bakery", amount: 6, minute: 500 }), pay(3, { minute: 515 })];
    ledger.apply(page(raw.slice(0, 2)), 0);
    ledger.apply(page(raw.slice(1), { next: 3 }), 1);
    ledger.apply(page(raw.slice(1), { next: 3 }), 1);
    const all = ledger.view();
    assert.deepEqual([all.amount, all.count], [raw.reduce((n, p) => n + p.amount, 0), 3]);
    assert.equal(ledger.from, 3);
    assert.deepEqual(ledger.view(["brewed"]).hours.map((h) => [h.hour, h.amount, h.count]), [[7, 4, 1], [8, 4, 1]]);
    assert.deepEqual(ledger.view(["bakery"]).hours.map((h) => [h.hour, h.amount, h.count]), [[8, 6, 1]]);
    assert.deepEqual(all.series.map((r) => r.value), [4, 10, 14], "the chart runs on the same payments");
  });

  test("a place nobody paid at reads zero in a run with sales; no run and no Banking are not zero", () => {
    const ledger = new SpendingLedger();
    assert.equal(ledger.view().availability, "no-run");
    ledger.apply(null, 0);
    assert.equal(ledger.view().availability, "no-run");
    ledger.apply(page([], { banking: false }), 0);
    assert.deepEqual([ledger.view().availability, ledger.view().amount], ["no-banking", 0]);
    ledger.apply(page([]), 0);
    assert.deepEqual([ledger.view().availability, ledger.view().amount, ledger.view().count], ["measured", 0, 0], "Banking and a run, no sale yet: a measured zero");
    ledger.apply(page([pay(1)]), 0);
    assert.deepEqual([ledger.view(["elsewhere"]).availability, ledger.view(["elsewhere"]).amount], ["measured", 0]);
  });

  test("a new run or a null page drops stale totals and cursors", () => {
    const ledger = new SpendingLedger();
    ledger.apply(page([pay(1), pay(2)]), 0);
    ledger.apply(page([pay(1, { amount: 9 })], { run: "r2", next: 1 }), 2);
    assert.equal(ledger.view().amount, 0, "a page of another run read from a stale cursor is not kept");
    assert.equal(ledger.from, 0, "and the next read starts at 0");
    ledger.apply(page([pay(1, { amount: 9 })], { run: "r2", next: 1 }), 0);
    assert.deepEqual([ledger.view().amount, ledger.from], [9, 1]);
    ledger.apply(null, 1);
    assert.deepEqual([ledger.view().availability, ledger.from], ["no-run", 0]);
  });

  test("only the latest session counts, restored receipts are not counted twice, and clearing is a fresh run", () => {
    const ledger = new SpendingLedger();
    ledger.apply(page([pay(1), pay(2)]), 0);
    ledger.apply(page([pay(3, { session: 1, amount: 6 })], { next: 3 }), 2);
    assert.deepEqual([ledger.view().session, ledger.view().amount, ledger.view().count], [1, 6, 1]);
    // The worker restarts a saved run: the same receipts come back from 0 under the same run id.
    ledger.clear();
    ledger.apply(page([pay(1), pay(2), pay(3, { session: 1, amount: 6 })]), 0);
    ledger.apply(page([pay(1), pay(2), pay(3, { session: 1, amount: 6 })]), 0);
    assert.deepEqual([ledger.view().session, ledger.view().amount, ledger.view().count], [1, 6, 1], "each id once");
    ledger.clear();
    assert.deepEqual([ledger.view().availability, ledger.view().amount, ledger.from], ["no-run", 0, 0]);
  });

  test("the session is the world's own, so a rewind with no sale since reads an empty session, not the old total", () => {
    const ledger = new SpendingLedger();
    ledger.apply(page([pay(1), pay(2, { amount: 10 })]), 0);
    assert.deepEqual([ledger.view().session, ledger.view().amount, ledger.view().count], [0, 14, 2]);
    ledger.apply(page([], { next: 2, session: 1 }), 2);
    assert.deepEqual([ledger.view().availability, ledger.view().session, ledger.view().amount, ledger.view().count, ledger.view().series.length], ["measured", 1, 0, 0, 0]);
    ledger.apply(page([pay(3, { session: 1, amount: 3 })], { next: 3, session: 1 }), 2);
    assert.deepEqual([ledger.view().session, ledger.view().amount], [1, 3]);
  });

  test("hours count each pass of midnight, so a second day does not fold into the first", () => {
    const ledger = new SpendingLedger();
    ledger.apply(page([pay(1, { minute: 1400 }), pay(2, { minute: 60 })]), 0);
    assert.deepEqual(ledger.view().hours.map((h) => h.hour), [23, 25]);
  });
});
