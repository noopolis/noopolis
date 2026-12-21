import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { LedgerEvent, MessageRecord } from "./message-spread.ts";
import { eventsUpTo, spreadView as fold } from "./spread-view.ts";

// The network's accepted message records the fixtures name: a share counts only when its message id is among them.
const said = { from: "a", text: "Come to the square", tick: 1150 };
const RECORDS: ReadonlyMap<string, MessageRecord> = new Map([["msg-1", said], ["msg-2", said], ["m1", said]]);
const spreadView = (events: readonly LedgerEvent[], tracked: ReadonlySet<string>, places?: readonly string[], accepted: ReadonlyMap<string, MessageRecord> | undefined = RECORDS) => fold(events, tracked, places, accepted);

// Events in the ledger's documented shape (LEDGER.md), for tests only.
const e = (kind: string, id: string, actor: string, minute: number, extra: Record<string, unknown> = {}, causes: string[] = []): LedgerEvent => ({
  event_id: `transmission:${id}:${kind}:${actor}:${minute}`, kind: "transmission." + kind, actor, cause_event_ids: causes,
  payload: { tick: minute, content: "Come to the square", value: { id, channel: "tv", scheduledMinute: 1140, minute, ...extra } },
});
const origin = { ...e("origin", "b1", "newsroom", 1140, { audience: ["a", "b", "c", "d"], sender: "City newsroom", issuedMinute: 1000 }), event_id: "transmission:b1:origin" };
const got = (who: string, minute: number, place: string): LedgerEvent => ({ ...e("received", "b1", who, minute, { place }, [`transmission:b1:delivered:${who}`]), event_id: `transmission:b1:received:${who}` });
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
    const v = spreadView([origin, sets("a"), got("a", 1141, "house-1"), share("s1", { messageId: "msg-1", status: "delivered" }), share("s2", {}), share("s3", { messageId: "msg-2", status: "denied" })], new Set(["a"]));
    const r = v.rows[0]!;
    assert.deepEqual([r.reposts.map((x) => x.messageId), r.unproven, r.denied], [["msg-1"], 1, 1]);
  });
  test("an invented message id, or no message records at all, never counts: the share is unverified", () => {
    const chain = [origin, sets("a"), got("a", 1141, "house-1")];
    const ok = share("s1", { messageId: "msg-1", status: "delivered" });
    assert.equal(fold([...chain, ok], new Set(["a"]), undefined, new Map([["msg-1", said]])).rows[0]!.reposts.length, 1, "a recorded message counts");
    const invented = fold([...chain, share("s1", { messageId: "made-up-9", status: "delivered" })], new Set(["a"]), undefined, new Map([["msg-1", said]])).rows[0]!;
    assert.deepEqual([invented.reposts.length, invented.unverified], [0, 1], "an id no record backs");
    const none = fold([...chain, ok], new Set(["a"])).rows[0]!;
    assert.deepEqual([none.reposts.length, none.unverified], [0, 1], "no records given: nothing is verified");
    const record = (r: MessageRecord) => fold([...chain, ok], new Set(["a"]), undefined, new Map([["msg-1", r]])).rows[0]!;
    assert.equal(record(said).reposts.length, 1, "the record is this sharer's and says what the share says");
    assert.deepEqual([record({ from: "a", text: "The meeting starts tomorrow.", tick: 1150 }).reposts.length, record({ from: "a", text: "The meeting starts tomorrow.", tick: 1150 }).unverified], [0, 1], "a real accepted message with other words is not this share's");
    assert.equal(record({ ...said, from: "b" }).reposts.length, 0, "a real message by someone else is not this sharer's");
    const deniedRecord = fold([...chain, ok], new Set(["a"]), undefined, new Map()).rows[0]!;
    assert.equal(deniedRecord.reposts.length, 0, "an id the records do not list as accepted");
  });
  test("with no message records the repost count is unknown, with records and none it is a real zero", () => {
    const chain = [origin, sets("a"), got("a", 1141, "house-1")];
    const ok = share("s1", { messageId: "msg-1", status: "delivered" });
    assert.equal(fold([...chain, ok], new Set(["a"])).rows[0]!.repostsKnown, false, "a share exists and nothing can check it");
    assert.equal(fold(chain, new Set(["a"])).rows[0]!.repostsKnown, true, "no share was recorded: zero is a measurement");
    const zero = fold([...chain, share("s1", { messageId: "x", status: "delivered" })], new Set(["a"]), undefined, new Map()).rows[0]!;
    assert.deepEqual([zero.repostsKnown, zero.reposts.length], [true, 0], "records given, none matches: a measured zero");
  });
  test("a receipt id is not a source message id", () => {
    const v = spreadView([origin, sets("a"), got("a", 1141, "house-1"), share("s1", { messageId: "transmission:b1:received:a" })], new Set(["a"]));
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
  test("a broken chain never counts: no delivery, a delivery of another bulletin, a receipt not caused by it", () => {
    const ok = { messageId: "msg-1", status: "delivered" };
    const fold = (...evs: LedgerEvent[]) => spreadView(evs, new Set(["a"])).rows[0]!;
    assert.equal(fold(origin, sets("a"), got("a", 1141, "house-1"), share("s1", ok)).reposts.length, 1, "the whole chain counts");
    assert.equal(fold(origin, got("a", 1141, "house-1"), share("s1", ok)).reposts.length, 0, "no delivery event");
    const orphan = { ...got("a", 1141, "house-1"), cause_event_ids: ["transmission:b1:origin"] };
    assert.equal(fold(origin, sets("a"), orphan, share("s1", ok)).reposts.length, 0, "a receipt that skips its delivery");
    const otherDelivery = { ...sets("a"), cause_event_ids: [] };
    assert.equal(fold(origin, otherDelivery, got("a", 1141, "house-1"), share("s1", ok)).reposts.length, 0, "a delivery the origin did not cause");
  });

  test("a replay cursor reads only the events written by its tick, and none of the live ledger ahead of it", () => {
    const events = [origin, sets("a"), sets("b"), got("a", 1141, "house-1"), got("b", 1142, "house-1"),
      { ...e("shared", "b1", "a", 1150, { messageId: "m1", status: "delivered" }, ["transmission:b1:received:a"]), event_id: "s" }];
    assert.equal(eventsUpTo(events, undefined).length, events.length);
    assert.equal(eventsUpTo(events, 1139).length, 0);
    const early = spreadView(eventsUpTo(events, 1141), new Set(["a", "b"])).rows[0];
    assert.equal(early?.exposed.length ?? 0, 1, "only the receipt at 1141, not the later ones or the repost");
    assert.equal(early?.reposts.length ?? 0, 0);
    assert.equal(spreadView(eventsUpTo(events, 1139), new Set(["a"])).availability, "none", "before the origin there is no Spread");
  });

  describe("chat expiry", () => {
    const chat: LedgerEvent = { ...origin, event_id: "transmission:c1:origin", payload: { ...origin.payload, value: { ...origin.payload.value, id: "c1", channel: "chat", audience: ["a", "b"] } } };
    const delivered = (who: string): LedgerEvent => ({ ...e("delivered", "c1", who, 1140, { place: "phone", channel: "chat" }, ["transmission:c1:origin"]), event_id: `transmission:c1:delivered:${who}` });
    const expired = (who: string, minute: number): LedgerEvent => ({ ...e("expired", "c1", who, minute, { place: "phone", channel: "chat" }, [`transmission:c1:delivered:${who}`]), event_id: `transmission:c1:expired:${who}` });
    const read = (who: string, minute: number): LedgerEvent => ({ ...e("received", "c1", who, minute, { place: "shop", channel: "chat" }, [`transmission:c1:delivered:${who}`]), event_id: `transmission:c1:received:${who}` });
    const events = [chat, delivered("a"), delivered("b"), read("b", 1200), expired("a", 2580)];
    const row = (cursor: number | undefined) => fold(eventsUpTo(events, cursor), new Set(["a", "b"])).rows[0]!;

    test("a chat that expired is no longer queued, and the expiry shows only from its own tick", () => {
      const before = row(2579), after = row(2580);
      assert.deepEqual([before.queued.map((t) => t.person), before.expired.length], [["a"], 0], "the day before it expires it is still queued");
      assert.deepEqual([after.queued.length, after.expired.map((t) => [t.person, t.minute])], [0, [["a", 2580]]], "at expiry it leaves the queue and is named");
      assert.equal(row(undefined).expired.length, 1, "live shows the same");
    });
    test("a genuine receipt stays a receipt, and a person with a receipt never also expires", () => {
      const v = row(undefined);
      assert.deepEqual(v.exposed.map((t) => t.person), ["b"]);
      const both = fold([...events, expired("b", 2600)], new Set(["a", "b"])).rows[0]!;
      assert.deepEqual([both.exposed.length, both.expired.map((t) => t.person)], [1, ["a"]], "an expiry written for someone who read it is ignored");
    });
    test("a spread view is not provisional unless the caller says the ledger is still catching up", () => {
      assert.equal(fold(events, new Set(["a"])).provisional, false);
    });
  });
});
