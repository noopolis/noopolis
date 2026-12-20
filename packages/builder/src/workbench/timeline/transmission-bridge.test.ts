import assert from "node:assert/strict";
import { test } from "vitest";
import type { SimEvent } from "../../simulation/live/index.ts";
import { bridgeDetail, bridgeKey, type BridgeView } from "./transmission-bridge.ts";

const event = (id: string, tick: number): SimEvent => ({ kind: "transmission." + id, event_id: id, payload: { tick } });
const post = (id: string, tick: number) => ({ id, status: "delivered" as const, from: "foreman", tick, text: "Heard: chalk triangle." });
const output = { tick: 60, transmissions: [event("origin", 20), event("received", 40)], transmissionMessages: [post("m1", 45)] }, input = { startMinute: 540, minutesPerTick: 1 };

test("a replayed tick before any bulletin event publishes none, whatever the live run holds, at that tick's minute", () => {
  assert.deepEqual(bridgeDetail("p", output, input, { at: 10, provisional: false }), { projectId: "p", tick: 10, minute: 550, events: [], messages: [] });
  assert.deepEqual(bridgeDetail("p", output, input, { at: 50, provisional: false }).messages, [post("m1", 45)]);
  assert.deepEqual(bridgeDetail("p", output, input, { at: 30, provisional: false }).events.map((e) => e.event_id), ["origin"]);
  assert.deepEqual(bridgeDetail("p", output, input, { provisional: false }).events.map((e) => e.event_id), ["origin", "received"]);
});

test("while a fuller session catches up, the events go out marked provisional", () => {
  assert.equal(bridgeDetail("p", output, input, { provisional: true }).provisional, true);
  assert.equal("provisional" in bridgeDetail("p", output, input, { provisional: false }), false);
});

// Live tick 7995 is 18:46 and three ticks: a replay of 18:46 shows tick 7992, the same minute and the same events.
test("a replay of the live minute and the return to live each reach the panels with the tick they show", () => {
  const run = { tick: 7995, transmissions: [event("received", 7964)] }, clock = { startMinute: 460, minutesPerTick: 1 / 12 };
  const key = (view: BridgeView): string => bridgeKey(bridgeDetail("p", run, clock, view), view);
  const live: BridgeView = { provisional: false }, replay: BridgeView = { at: 7992, provisional: false };
  assert.equal(bridgeDetail("p", run, clock, replay).minute, bridgeDetail("p", run, clock, live).minute);
  assert.notEqual(key(replay), key(live), "the replay reaches the panels");
  assert.notEqual(key({ at: 7993, provisional: false }), key(replay), "a replay step within the minute reaches them");
  // Live play speaks once a minute or on a new event; a panel that needs the live tick asks for the newest copy.
  assert.equal(key({ provisional: false }), bridgeKey(bridgeDetail("p", { ...run, tick: 7992 }, clock, live), live));
});
