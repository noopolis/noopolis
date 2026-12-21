import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { nextPaymentNumber, openingOf, parsePayment, paymentCount, paymentId, paymentOf, paymentsOf, paymentsSince, runProblems } from "./payments.ts";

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
    // Sessions come from the record's `session` entries only: a later tick after a jump back is still the new session.
    const record = [sale, { kind: "arrive", tick: 43 }, { kind: "session", tick: 0, session: 1, from: 43 }, { ...sale, tick: 60, payment: "pay-2" }, { ...sale, tick: 9, payment: "pay-3" }];
    assert.deepEqual(paymentsOf(record).map((payment) => [payment.id, payment.session]), [["pay-1", 0], ["pay-2", 1], ["pay-3", 1]]);
    assert.deepEqual(paymentsOf(record, 4).map((payment) => [payment.id, payment.session]), [["pay-3", 1]]);
    assert.equal(paymentCount(record), 3);
    // Pages count payments and carry the current session, also after a rewind with no sale yet.
    assert.deepEqual(paymentsSince(record, 2).payments.map((payment) => payment.id), ["pay-3"]);
    assert.deepEqual(paymentsSince([sale, { kind: "session", tick: 0, session: 1 }], 1), { payments: [], from: 1, next: 1, session: 1 });
    assert.equal(paymentsSince(record, 9).from, 0, "a cursor past the run's payments starts over");
  });

  test("an opening that names the run's next payment numbers the sales after it from there", () => {
    const opening = { kind: "opening", tick: 42, source: "live", accounts: {}, next: 5 };
    assert.equal(nextPaymentNumber([sale]), 1, "no opening: the record's own count");
    assert.equal(nextPaymentNumber([sale, { kind: "opening", tick: 42, source: "design", accounts: {} }, sale]), 2);
    assert.equal(nextPaymentNumber([sale, opening]), 5, "the arm's own guesses before the opening do not count");
    assert.equal(nextPaymentNumber([sale, opening, { ...sale, payment: "pay-6" }]), 6);
  });

  test("replays from the opening on, keeping a legacy save's receipts before it as evidence", () => {
    const opening = { kind: "opening", tick: 42, source: "legacy", prior: "receipts", accounts: { ana: { balance: 46, owed: 0, limit: 100 }, "place:cafe": { balance: 4, owed: 0, limit: 0 } } };
    const record = [sale, opening, { ...sale, payment: "pay-2", sellerBalance: 8, buyerBalance: 42 }];
    assert.equal(openingOf(record)?.prior, "receipts");
    assert.deepEqual(paymentsOf(record).map((payment) => payment.id), ["pay-1", "pay-2"]);
    assert.deepEqual(runProblems(record), []);
  });

  test("names a duplicate receipt by where it sits, the same object or a copy, and never blames the sale between", () => {
    const opening = { kind: "opening", tick: 42, source: "legacy", prior: "receipts", accounts: { ana: { balance: 46, owed: 0, limit: 100 }, "place:cafe": { balance: 4, owed: 0, limit: 0 } } };
    const second = { ...sale, payment: "pay-2", sellerBalance: 8, buyerBalance: 42 }, record = [sale, opening, second];
    // The receipt before the opening appears again after it: that copy moves money again, the one before it does not.
    const twice = ["payment pay-1 recorded twice", "pay-1: till holds 12, payment says 4", "pay-1: buyer holds 38, payment says 46"];
    assert.deepEqual(runProblems([...record, sale]), twice, "the same object");
    assert.deepEqual(runProblems([...record, { ...sale }]), twice, "a copy");
    assert.deepEqual(runProblems(JSON.parse(JSON.stringify([...record, sale]))), twice, "read back from JSON");
    assert.deepEqual(runProblems([sale, opening, { ...second, sellerBalance: 99 }]), ["pay-2: till holds 8, payment says 99"]);
  });

  test("reads a run's opening from its record, never from the design", () => {
    const record = [{ kind: "opening", tick: 0, source: "legacy", accounts: { ana: { balance: 50, owed: 0, limit: 0 }, bad: { balance: "x" } } }, sale];
    assert.deepEqual([...openingOf(record)?.accounts ?? []], [["ana", { balance: 50, owed: 0, limit: 0 }]]);
    assert.equal(openingOf(record)?.source, "legacy");
    assert.equal(openingOf([sale]), undefined);
    assert.deepEqual(runProblems([sale]), ["the record has no opening entry"]);
  });

  test("parses a payment from untrusted JSON only when every field is whole", () => {
    const row = { id: "pay-1-bo-1", tick: 1, minute: 0, time: "00:00", place: "cafe", buyer: "bo", seller: "place:cafe", amount: 3, method: "cash", sellerBalance: 3, buyerBalance: 7 };
    assert.equal(parsePayment(row)?.method, "cash");
    assert.equal(parsePayment({ ...row, method: "cheque" }), undefined);
    assert.equal(parsePayment({ ...row, amount: "3" }), undefined);
  });
});
