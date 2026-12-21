// The real Berlin newsroom engine: Foreman reads a Building chat message and posts it twice, once to the newsroom room
// the network accepts and once to a room it denies. Each post is recorded once with its own message id, outcome and the
// receipt it rests on; only the accepted one spreads the message. A second session of the same input (a replay) writes
// the same events.
import assert from "node:assert/strict";
import { test } from "vitest";
import { REPOST_TEXT, repostNewsroom } from "./transmission-spread-test-support.ts";
import { backedShare, engineModule, prepareSession, transmissionLedger, type LiveSession, type NetworkPost, type SessionInput, type SimEvent } from "../live/index.ts";

test("each post of a bulletin names its message and outcome, only the accepted one spreads it, and a replay writes the same events", async () => {
  const input = prepareSession(repostNewsroom()).input;
  assert.ok(input);
  const engine: { createSession(input: SessionInput): LiveSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const run = (): { events: SimEvent[]; messages: { id: string; status: string }[]; posts: NetworkPost[] } => {
    const session = engine.createSession(input);
    const steps = Array.from({ length: 8 }, () => session.step(0));
    return { events: steps.at(-1)!.frame.transmissions ?? [], messages: steps.flatMap((s) => s.messages as { id: string; status: string }[]),
      posts: steps.at(-1)!.frame.transmissionMessages ?? [] };
  };
  const live = run();
  assert.deepEqual(live.messages.map((m) => [m.id, m.status]), [["browser-agent:repost-newsroom", "delivered"], ["browser-agent:repost-unavailable", "denied"],
    ["browser-agent:own-talk", "delivered"]]);
  const shared = live.events.filter((e) => e.kind === "transmission.shared");
  // Each post names its own message and the network's outcome; both rest on Foreman's receipt.
  assert.deepEqual(shared.map((e) => [e.event_id, (e.payload.value as { status: string }).status, e.cause_event_ids]), [
    ["transmission:review-chat:shared:foreman:browser-agent:repost-newsroom", "delivered", ["transmission:review-chat:received:foreman"]],
    ["transmission:review-chat:shared:foreman:browser-agent:repost-unavailable", "denied", ["transmission:review-chat:received:foreman"]]]);
  assert.deepEqual(transmissionLedger(live.events)[0]!.shared.map((s) => s.messageId), ["browser-agent:repost-newsroom"], "only the accepted post spreads it");
  // The posts as the network returned them, for a consumer to check each share against: the real ids and outcomes.
  // Only posts that quote a bulletin are kept, with their text; Foreman's own talk is not.
  assert.deepEqual(live.posts.map((p) => [p.id, p.status, p.from, p.text]), live.messages.slice(0, 2).map((m) => [m.id, m.status, "foreman", REPOST_TEXT]));
  assert.deepEqual(shared.map((e) => backedShare(e, live.posts)), [true, false]);
  const value = shared[0]!.payload.value as { messageId: string; room: string; chain: string[]; minute: number };
  assert.deepEqual([value.messageId, value.room, value.chain], ["browser-agent:repost-newsroom", "newsroom",
    ["transmission:review-chat:origin", "transmission:review-chat:delivered:foreman", "transmission:review-chat:received:foreman"]]);
  assert.equal(value.minute, Math.round(value.minute * 1e6) / 1e6, "a clean run minute");
  assert.equal(new Set(live.events.map((e) => e.event_id)).size, live.events.length, "each event once");
  assert.deepEqual(run().events, live.events, "a replay of the same input writes the same events");
}, 300_000);

test("City TV reaches only the crowd's homes, never the transit gateways visitors and commuters enter by", () => {
  const settings = prepareSession(repostNewsroom()).input?.settings;
  assert.ok(settings?.crowdHomes?.length);
  assert.ok(settings.crowdHomes.every((id) => !id.startsWith("map-gate-") && !id.startsWith("park-")), settings.crowdHomes.join(", "));
  assert.deepEqual(settings.crowdHomes.filter((id) => id.startsWith("map-home-")), ["map-home-friedrichstadt-1", "map-home-friedrichstadt-2"]);
});
