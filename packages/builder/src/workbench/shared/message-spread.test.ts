import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { messageSpread, type LedgerEvent } from "./message-spread.ts";

// Events written to the ledger's documented shape, for tests only: no run has produced them yet.
const ev = (kind: string, id: string, minute: number, actor: string | undefined, extra: Partial<LedgerEvent> & { audience?: string[]; scheduledMinute?: number; channel?: "tv" | "chat"; sender?: string } = {}): LedgerEvent => ({
  event_id: extra.event_id ?? `transmission:${id}:${kind.split(".")[1]}${actor ? ":" + actor : ""}`, kind, ...(actor && { actor }),
  ...(extra.cause_event_ids && { cause_event_ids: extra.cause_event_ids }),
  payload: { tick: minute, content: "Come to the square", value: { id, channel: extra.channel ?? "tv", scheduledMinute: extra.scheduledMinute ?? minute, minute, ...(extra.audience && { audience: extra.audience }), ...(extra.sender && { sender: extra.sender }) } },
});
const origin = (id: string, minute: number, audience: string[], channel: "tv" | "chat" = "tv") => ev("transmission.origin", id, minute, "newsroom", { audience, channel, sender: "City newsroom", event_id: `transmission:${id}:origin` });
const deliveredTo = (id: string, who: string, channel: "tv" | "chat" = "tv") => ev("transmission.delivered", id, 1140, who, { channel, cause_event_ids: [`transmission:${id}:origin`] });
const received = (id: string, minute: number, who: string, channel: "tv" | "chat" = "tv") => ev("transmission.received", id, minute, who, { channel, cause_event_ids: [`transmission:${id}:delivered:${who}`] });
const withMessage = (e: LedgerEvent, messageId: string): LedgerEvent => ({ ...e, payload: { ...e.payload, value: { ...e.payload.value, messageId, status: "delivered" } } });
const shared = (id: string, minute: number, who: string): LedgerEvent => withMessage(ev("transmission.shared", id, minute, who, { event_id: `transmission:${id}:shared:${who}:${minute}`, cause_event_ids: [`transmission:${id}:received:${who}`] }), `msg-${who}-${minute}`);

describe("message spread", () => {
  const tv = origin("b1", 1140, ["ana", "ben", "cy"]);
  const chat = origin("c1", 1200, ["ana", "dee"], "chat");

  test("a person is exposed once however often they post, and each repost matches its origin bulletin", () => {
    const events = [tv, deliveredTo("b1", "ana"), deliveredTo("b1", "ben"), received("b1", 1141, "ana"), received("b1", 1142, "ben"), shared("b1", 1150, "ana"), shared("b1", 1160, "ana"), shared("b1", 1170, "ben")];
    const report = messageSpread(events, new Map(events.flatMap((x) => (x.payload.value.messageId ? [[x.payload.value.messageId, { from: x.actor ?? "", text: x.payload.content ?? "", tick: x.payload.tick }] as const] : []))));
    const b = report.bulletins[0]!;
    assert.deepEqual(b.exposed.map((x) => x.person), ["ana", "ben"]);
    assert.equal(b.reposts.length, 3, "three separate posts, three timestamps");
    assert.deepEqual(b.reposts.map((r) => [r.person, r.minute, r.originId]), [["ana", 1150, "b1"], ["ana", 1160, "b1"], ["ben", 1170, "b1"]]);
    assert.deepEqual(report.exposedResidents, ["ana", "ben"]);
    assert.deepEqual(report.unmatchedReposts, []);
  });

  test("a message waiting on a phone is queued, not exposed, until a receipt names the person", () => {
    const delivered = (who: string) => ev("transmission.delivered", "c1", 1200, who, { channel: "chat", cause_event_ids: ["transmission:c1:origin"] });
    const queuedOnly = messageSpread([chat, delivered("ana"), delivered("dee")]);
    assert.deepEqual(queuedOnly.bulletins[0]!.queued.map((x) => x.person), ["ana", "dee"]);
    assert.deepEqual(queuedOnly.exposedResidents, []);
    const later = messageSpread([chat, delivered("ana"), delivered("dee"), received("c1", 1230, "dee", "chat")]);
    assert.deepEqual(later.bulletins[0]!.queued.map((x) => x.person), ["ana"]);
    assert.deepEqual(later.bulletins[0]!.exposed.map((x) => [x.person, x.minute]), [["dee", 1230]]);
  });

  test("an ineligible resident and a receipt dated before the due minute are excluded and shown as such", () => {
    const report = messageSpread([tv, received("b1", 1141, "zed"), received("b1", 1100, "cy"), received("b1", 1145, "ana")]);
    const b = report.bulletins[0]!;
    assert.deepEqual(b.exposed.map((x) => x.person), ["ana"]);
    assert.deepEqual(b.excluded.map((x) => [x.person, x.reason]), [["cy", "before due"], ["zed", "not in audience"]]);
    assert.deepEqual(report.exposedResidents, ["ana"]);
  });

  test("two bulletins count a shared resident once across both", () => {
    const report = messageSpread([tv, chat, received("b1", 1141, "ana"), received("c1", 1205, "ana", "chat"), received("c1", 1206, "dee", "chat")]);
    assert.deepEqual(report.bulletins.map((b) => b.exposed.length), [1, 2]);
    assert.deepEqual(report.exposedResidents, ["ana", "dee"]);
  });

  test("a repost with no receipt behind it, or another person's receipt, is not matched or counted", () => {
    const orphan = shared("b1", 1180, "ben");
    const report = messageSpread([tv, received("b1", 1141, "ana"), orphan, ev("transmission.shared", "b1", 1190, "ana", { event_id: "x", cause_event_ids: ["transmission:b1:received:cy"] })]);
    assert.equal(report.bulletins[0]!.reposts.length, 0);
    assert.equal(report.unmatchedReposts.length, 2);
    assert.deepEqual(report.exposedResidents, ["ana"], "a repost never exposes anyone");
  });

  test("duplicate event ids count once, other events are ignored, and no events means an empty report", () => {
    const report = messageSpread([tv, received("b1", 1141, "ana"), received("b1", 1141, "ana"), { event_id: "w", kind: "weather.changed", payload: { tick: 1, value: { id: "b1", channel: "tv", scheduledMinute: 0, minute: 0 } } }]);
    assert.equal(report.bulletins[0]!.exposed.length, 1);
    assert.deepEqual(messageSpread([]), { bulletins: [], exposedResidents: [], unmatchedReposts: [] });
  });
});

describe("which bulletin a post belongs to", () => {
  const base = (): LedgerEvent[] => [origin("b1", 1140, ["ana"]), origin("b2", 1140, ["ana"]), deliveredTo("b1", "ana"), deliveredTo("b2", "ana"), received("b1", 1141, "ana")];
  const post = (bulletin: string, minute: number, messageId = "m-1"): LedgerEvent => ({ ...withMessage(ev("transmission.shared", bulletin, minute, "ana", { event_id: `transmission:${bulletin}:shared:ana:${messageId}`, cause_event_ids: [`transmission:${bulletin}:received:ana`] }), messageId) });
  const record = (tick: number, origin?: string) => new Map([["m-1", { from: "ana", text: "Come to the square", tick, ...(origin && { origin }) }]]);
  const counts = (events: LedgerEvent[], records: ReadonlyMap<string, { from: string; text: string; tick: number; origin?: string }> | undefined) => messageSpread(events, records).bulletins.map((b) => [b.id, b.reposts.length, b.unverified.length]);

  test("a post made before a bulletin's receipt is never credited to that bulletin", () => {
    // The post was accepted at tick 1150 and shared from b1's receipt at 1141; b2 was received only at 1200, after the post.
    const events = [...base(), received("b2", 1200, "ana"), post("b1", 1150), post("b2", 1210)];
    assert.deepEqual(counts(events, record(1150)), [["b1", 1, 0], ["b2", 0, 1]], "the receipt at 1200 comes after the post at 1150");
  });
  test("a post two bulletins could both claim credits neither unless its record names one", () => {
    const events = [...base(), received("b2", 1145, "ana"), post("b1", 1150), post("b2", 1150)];
    assert.deepEqual(counts(events, record(1150)), [["b1", 0, 1], ["b2", 0, 1]], "ambiguous: both stay unverified");
    assert.deepEqual(counts(events, record(1150, "b2")), [["b1", 0, 1], ["b2", 1, 0]], "the record names b2: only b2 is credited, once");
    assert.deepEqual(counts(events, record(1150, "b9")), [["b1", 0, 1], ["b2", 0, 1]], "a record naming another bulletin credits neither");
  });
  test("a post that was accepted after the share was written, or with no tick, is not verified", () => {
    const events = [...base(), post("b1", 1150)];
    assert.deepEqual(counts(events, record(1160)), [["b1", 0, 1], ["b2", 0, 0]], "the share was written at 1150, before the post");
    assert.deepEqual(counts(events, record(1141)), [["b1", 1, 0], ["b2", 0, 0]], "a post at the receipt's own tick counts");
  });
});
