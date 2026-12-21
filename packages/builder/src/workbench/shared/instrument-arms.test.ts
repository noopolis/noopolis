import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { Payment } from "@noopolis/model";
import type { LedgerEvent } from "./message-spread.ts";
import { matchedEnd, summarizeArmSpending, summarizeArmSpread } from "./instrument-arms.ts";

const pay = (id: string, tick: number, amount: number, buyer = "a"): Payment => ({ id, session: 0, tick, time: "", minute: tick, place: "shop", buyer, seller: "till", amount, method: "debit", sellerBalance: 0, buyerBalance: 0 });
const ev = (kind: string, id: string, actor: string, tick: number, extra: Record<string, unknown> = {}, causes: string[] = []): LedgerEvent => ({
  event_id: `transmission:${id}:${kind}:${actor}`, kind: "transmission." + kind, actor, cause_event_ids: causes,
  payload: { tick, content: "Come", value: { id, channel: "tv", scheduledMinute: tick, minute: tick, ...extra } },
});
const bulletin = (id: string, tick: number): LedgerEvent[] => [
  { ...ev("origin", id, "news", tick, { audience: ["a"], sender: "N" }), event_id: `transmission:${id}:origin` },
  { ...ev("delivered", id, "a", tick, { place: "home" }, [`transmission:${id}:origin`]), event_id: `transmission:${id}:delivered:a` },
  { ...ev("received", id, "a", tick + 1, { place: "home" }, [`transmission:${id}:delivered:a`]), event_id: `transmission:${id}:received:a` },
];

describe("per-arm spending and spread", () => {
  const w = { from: 10, to: 20 };
  test("spending counts only the matched window and keeps a missing record apart from zero", () => {
    const [a, b, c, d] = summarizeArmSpending([
      { id: "a", payments: [pay("p1", 5, 100), pay("p2", 12, 7), pay("p3", 20, 3, "b"), pay("p4", 30, 50)], banking: true },
      { id: "b", payments: [], banking: true },
      { id: "c", payments: undefined, banking: true },
      { id: "d", payments: [], banking: false },
    ], w);
    assert.deepEqual(a, { id: "a", coverage: "measured", amount: 10, count: 2, buyers: 2, outside: { before: 1, after: 1 } });
    assert.equal(b!.coverage === "measured" && b!.count, 0, "a recorded arm with no sale is a real zero");
    assert.equal(c!.coverage, "none");
    assert.equal(d!.coverage, "none");
  });
  test("spread drops a bulletin sent before the window and an arm without a ledger is not measured", () => {
    const [a, b] = summarizeArmSpread([{ id: "a", events: [...bulletin("old", 2), ...bulletin("new", 12)] }, { id: "b", events: undefined }], new Set(["a"]), w);
    assert.ok(a!.coverage === "measured" && a!.view.rows.length === 1 && a!.view.rows[0]!.id === "new");
    assert.equal(b!.coverage, "none");
  });
  test("a bulletin from before the window is inherited whole, an empty ledger is not a missing one, a reversed window measures nothing", () => {
    const events = [...bulletin("old", 2), ...bulletin("new", 12), { ...ev("received", "old", "a", 14, { place: "home" }, ["transmission:old:delivered:a"]), event_id: "transmission:old:received:late" }];
    const [a] = summarizeArmSpread([{ id: "a", events }], new Set(["a"]), w);
    assert.ok(a!.coverage === "measured" && a!.view.rows.length === 1 && a!.view.rows[0]!.id === "new" && a!.view.unmatched.length === 0);
    const [empty] = summarizeArmSpread([{ id: "e", events: [] }], new Set(["a"]), w);
    assert.equal(empty!.coverage, "empty");
    const [rev] = summarizeArmSpread([{ id: "r", events }], new Set(["a"]), { from: 20, to: 10 });
    assert.equal(rev!.coverage, "none");
    assert.equal(summarizeArmSpending([{ id: "r", payments: [], banking: true }], { from: 20, to: 10 })[0]!.coverage, "none");
  });
  test("the matched end is the shortest arm", () => {
    assert.equal(matchedEnd([30, 22, undefined]), 22);
    assert.equal(matchedEnd([undefined]), undefined);
  });
});
