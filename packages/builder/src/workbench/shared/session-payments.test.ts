import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { paymentsReply } from "./session-payments.ts";

const row = { id: "pay-42-ana-1", tick: 42, minute: 495, time: "08:15", place: "cafe", buyer: "ana", seller: "place:cafe", amount: 4, method: "debit", sellerBalance: 4, buyerBalance: 46 };

describe("session payments", () => {
  test("keeps whole payments from a worker reply and drops the rest", () => {
    const page = paymentsReply({ run: "run-1", next: 9, from: 0, payments: [row, { ...row, amount: -1 }, "x"] });
    assert.deepEqual(page?.payments.map((payment) => payment.id), ["pay-42-ana-1"]);
    assert.equal(page?.next, 9);
    assert.equal(paymentsReply(null), null);
    assert.equal(paymentsReply({ run: "run-1", payments: [] }), null);
  });
});
