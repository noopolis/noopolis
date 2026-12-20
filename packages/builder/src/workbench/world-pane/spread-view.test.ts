import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { LedgerEvent } from "./message-spread.ts";
import { spreadView } from "./spread-view.ts";

// Events in the ledger's documented shape (LEDGER.md), for tests only.
const e = (kind: string, id: string, actor: string, minute: number, extra: Record<string, unknown> = {}, causes: string[] = []): LedgerEvent => ({
  event_id: `transmission:${id}:${kind}:${actor}:${minute}`, kind: "transmission." + kind, actor, cause_event_ids: causes,
  payload: { tick: minute, content: "Come to the square", value: { id, channel: "tv", scheduledMinute: 1140, minute, ...extra } },
});
const origin = { ...e("origin", "b1", "newsroom", 1140, { audience: ["a", "b", "c", "d"], sender: "City newsroom", issuedMinute: 1000 }), event_id: "transmission:b1:origin" };
const got = (who: string, minute: number, place: string): LedgerEvent => ({ ...e("received", "b1", who, minute, { place }, ["transmission:b1:origin"]), event_id: `transmission:b1:received:${who}` });
const sets = (who: string): LedgerEvent => ({ ...e("delivered", "b1", who, 1140, { place: "home-" + who }, ["transmission:b1:origin"]), event_id: `transmission:b1:delivered:${who}` });

describe("spread view", () => {
  const events = [origin, sets("a"), sets("b"), sets("c"), sets("d"), got("a", 1141, "house-1"), got("b", 1142, "house-1"), got("c", 1143, "house-2"),
    { ...e("shared", "b1", "a", 1150, { messageId: "m1", status: "delivered" }, ["transmission:b1:received:a"]), event_id: "transmission:b1:shared:a:1150" }];

  test("counts tracked residents once, addresses apart from residents, and leaves the untracked out of the denominator", () => {
    const v = spreadView(events, new Set(["a", "b", "c"]));
    const r = v.rows[0]!;
    assert.deepEqual([r.tracked, r.untracked, r.exposed.length, r.addresses, r.queued.length, r.reposts.length], [3, 1, 3, 2, 0, 1]);
    assert.equal(r.issuedMinute, 1000, "the designer's issue time, not the send time");
    assert.equal(v.residents, 3);
  });

  test("a queued phone message is not exposure, and a place scope counts only receipts there", () => {
    const queued = spreadView([origin, sets("a")], new Set(["a"]));
    assert.deepEqual([queued.rows[0]!.exposed.length, queued.rows[0]!.queued.length], [0, 1]);
    const there = spreadView(events, new Set(["a", "b", "c"]), ["house-2"]);
    assert.deepEqual([there.rows[0]!.exposed.map((t) => t.person), there.rows[0]!.addresses], [["c"], 1]);
  });

  test("no transmission is none, not a zero", () => {
    assert.equal(spreadView([], new Set(["a"])).availability, "none");
  });

  test("a repost with no receipt behind it is unmatched, never counted", () => {
    const v = spreadView([origin, { ...e("shared", "b1", "a", 1150, {}, []), event_id: "transmission:b1:shared:a:1150" }], new Set(["a"]));
    assert.deepEqual([v.rows[0]!.reposts.length, v.unmatched.length], [0, 1]);
  });
});

describe("repost provenance", () => {
  const share = (id: string, extra: Record<string, unknown>): LedgerEvent => ({ ...e("shared", "b1", "a", 1150, extra, ["transmission:b1:received:a"]), event_id: id });
  test("only a share that names a source message counts; a denied post and a share with no source never do", () => {
    const v = spreadView([origin, got("a", 1141, "house-1"), share("s1", { messageId: "msg-1", status: "delivered" }), share("s2", {}), share("s3", { messageId: "msg-2", status: "denied" })], new Set(["a"]));
    const r = v.rows[0]!;
    assert.deepEqual([r.reposts.map((x) => x.messageId), r.unproven, r.denied], [["msg-1"], 1, 1]);
  });
  test("a receipt id is not a source message id", () => {
    const v = spreadView([origin, got("a", 1141, "house-1"), share("s1", { messageId: "transmission:b1:received:a" })], new Set(["a"]));
    assert.deepEqual([v.rows[0]!.reposts.length, v.rows[0]!.unproven], [0, 1]);
  });
  test("blank, missing-status, receipt-id, ineligible and duplicate sources never count; a real delivered message does", () => {
    const ok = { messageId: "msg-1", status: "delivered" };
    const base = [origin, sets("a"), sets("b"), got("a", 1141, "house-1"), got("b", 1142, "house-1")];
    const view = (...shares: LedgerEvent[]) => spreadView([...base, ...shares], new Set(["a", "b"])).rows[0]!;
    assert.equal(view(share("s1", ok)).reposts.length, 1, "a legitimate repost counts");
    assert.equal(view(share("s1", { ...ok, messageId: "" })).unproven, 1, "blank");
    assert.equal(view(share("s1", { ...ok, messageId: "   " })).unproven, 1, "blank spaces");
    assert.equal(view(share("s1", { messageId: "msg-1" })).unproven, 1, "no success status");
    assert.equal(view(share("s1", { messageId: "msg-1", status: "queued" })).unproven, 1, "a status that is not delivered");
    assert.equal(view(share("s1", { ...ok, messageId: "transmission:b1:received:b" })).unproven, 1, "another resident's receipt id");
    assert.equal(view(share("s1", { ...ok, messageId: "transmission:b1:received:a" })).unproven, 1, "its own receipt id");
    const twice = view(share("s1", ok), share("s2", ok));
    assert.deepEqual([twice.reposts.length, twice.unproven], [1, 0], "the same message counts once");
    const two = view(share("s1", ok), share("s2", { ...ok, messageId: "msg-2" }));
    assert.equal(two.reposts.length, 2, "two different messages are two reposts");
  });

  test("a share whose receipt did not expose the resident, or that does not quote the bulletin, is not a repost", () => {
    const ok = { messageId: "msg-1", status: "delivered" };
    const late = { ...got("a", 1100, "house-1") };
    const early = spreadView([origin, sets("a"), late, share("s1", ok)], new Set(["a"])).rows[0]!;
    assert.deepEqual([early.exposed.length, early.reposts.length, early.unproven], [0, 0, 1], "a receipt before it was due is excluded, so nothing links to it");
    const other = { ...share("s1", ok), payload: { ...share("s1", ok).payload, content: "Something else entirely" } };
    const v = spreadView([origin, sets("a"), got("a", 1141, "house-1"), other], new Set(["a"])).rows[0]!;
    assert.deepEqual([v.reposts.length, v.unproven], [0, 1]);
  });
});
