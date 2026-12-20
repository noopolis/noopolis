import assert from "node:assert/strict";
import { test } from "vitest";
import type { SimEvent } from "../../simulation/live/index.ts";
import { bridgeDetail } from "./transmission-bridge.ts";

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
