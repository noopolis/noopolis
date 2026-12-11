import assert from "node:assert/strict";
import { test } from "vitest";
import { saleNote } from "./world-notes.ts";

test("a sale the run reports becomes a short note over the buyer, naming how they paid and the till after it", () => {
  assert.equal(saleNote("pays 4 by debit card for the flat white at Corner Café (till 504)"), "Paid 4 by debit card, till 504");
  assert.equal(saleNote("pays 3 in cash at Corner Café (till 7)"), "Paid 3 in cash, till 7");
  assert.equal(saleNote("withdraw 20 at the cash machine"), undefined);
});
