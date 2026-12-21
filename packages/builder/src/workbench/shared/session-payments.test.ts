import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { paymentsReply } from "./session-payments.ts";

const row = { id: "pay-1", session: 0, tick: 42, minute: 495, time: "08:15", place: "cafe", buyer: "ana", seller: "place:cafe", amount: 4, method: "debit", sellerBalance: 4, buyerBalance: 46 };

describe("session payments", () => {
  test("keeps whole payments from a worker reply and drops the rest", () => {
    const page = paymentsReply({ run: "run-1", banking: true, next: 9, from: 0, session: 1, payments: [row, { ...row, amount: -1 }, "x"] });
    assert.deepEqual(page?.payments.map((payment) => payment.id), ["pay-1"]);
    assert.equal(page?.next, 9);
    assert.equal(page?.session, 1, "the current session reads even when it has no sale");
    // No Banking reads apart from no sales yet.
    assert.deepEqual(paymentsReply({ run: "run-1", banking: false, next: 2, from: 0, session: 0, payments: [] }), { run: "run-1", banking: false, payments: [], next: 2, session: 0 });
    assert.equal(paymentsReply(null), null);
    assert.equal(paymentsReply({ run: "run-1", next: 0, session: 0, payments: [] }), null, "a reply without the Banking flag is refused");
    assert.equal(paymentsReply({ run: "run-1", banking: true, next: 0, payments: [] }), null, "a reply without the session is refused");
  });
});
