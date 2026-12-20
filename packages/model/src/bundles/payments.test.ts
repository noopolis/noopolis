import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { parsePayment, paymentCount, paymentId, paymentOf, paymentsOf } from "./payments.ts";

const sale = { kind: "bank", tick: 42, minute: 495, time: "08:15", agent: "ana", from: "debit", to: "place", sum: 4, party: "place:cafe",
  payment: "pay-1", place: "cafe", item: "flat white", sellerBalance: 4, buyerBalance: 46 };

describe("payments", () => {
  test("only a settled sale into a place's till is a payment", () => {
    assert.equal(paymentId(0), "pay-1");
    assert.deepEqual(paymentOf(sale), { id: "pay-1", session: 0, tick: 42, minute: 495, time: "08:15", place: "cafe", buyer: "ana", seller: "place:cafe",
      amount: 4, method: "debit", item: "flat white", sellerBalance: 4, buyerBalance: 46, buyerOwed: undefined });
    // A wage, a transfer, an untagged sale, a till that is not the place's and an arrival are no payments.
    assert.deepEqual(paymentsOf([
      { kind: "bank", agent: "place:cafe", from: "account", to: "person", sum: 60, party: "max", place: "cafe", action: "wage" },
      { ...sale, payment: undefined }, { ...sale, party: "place:bakery" }, { ...sale, sum: 0 }, { kind: "arrive", agent: "ana", place: "cafe" },
    ]), []);
  });

  test("numbers sessions by the clock going back, and pages from an index keep them", () => {
    const record = [sale, { kind: "arrive", tick: 43 }, { ...sale, tick: 2, payment: "pay-2" }, { ...sale, tick: 9, payment: "pay-3" }];
    assert.deepEqual(paymentsOf(record).map((payment) => [payment.id, payment.session]), [["pay-1", 0], ["pay-2", 1], ["pay-3", 1]]);
    assert.deepEqual(paymentsOf(record, 3).map((payment) => [payment.id, payment.session]), [["pay-3", 1]]);
    assert.equal(paymentCount(record), 3);
  });

  test("parses a payment from untrusted JSON only when every field is whole", () => {
    const row = { id: "pay-1-bo-1", tick: 1, minute: 0, time: "00:00", place: "cafe", buyer: "bo", seller: "place:cafe", amount: 3, method: "cash", sellerBalance: 3, buyerBalance: 7 };
    assert.equal(parsePayment(row)?.method, "cash");
    assert.equal(parsePayment({ ...row, method: "cheque" }), undefined);
    assert.equal(parsePayment({ ...row, amount: "3" }), undefined);
  });
});
