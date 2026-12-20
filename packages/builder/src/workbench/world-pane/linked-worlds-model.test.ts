import assert from "node:assert/strict";
import { test } from "vitest";
import type { WorldLink } from "../../simulation/live/index.ts";
import { bridgeView } from "./linked-worlds-model.ts";

const names: Record<string, string> = { ams: "Amsterdam", ber: "Berlin", par: "Paris" };
const name = (id: string): string => names[id] ?? "A removed world";
const link: WorldLink = { id: "w1", source: "ams", target: "ber", carries: "weather", every: 60, state: "active" };

test("the Linked worlds panel reads this world's real link from either end, and says so when there is none", () => {
  const unlinked = bridgeView({ id: "par", name: "Paris" }, { links: [link], allows: { ber: ["ams"] }, received: {}, runs: {} }, name);
  assert.equal(unlinked.status, "Not linked");
  assert.deepEqual([unlinked.sender.name, unlinked.sender.here, unlinked.receiver.id, unlinked.read, unlinked.write], ["Paris", true, null, "None", "None"]);

  const sending = bridgeView({ id: "ams", name: "Amsterdam" }, { links: [link], allows: { ber: ["ams"] }, received: {}, runs: {} }, name);
  assert.deepEqual([sending.status, sending.subtitle], ["Active", "Shared weather · Every 1 h · One way"]);
  assert.deepEqual([sending.sender.name, sending.sender.here, sending.receiver.name, sending.receiver.here], ["Amsterdam", true, "Berlin", false]);
  assert.deepEqual([sending.read, sending.write], ["Sender weather only", "Weather values only"]);

  const receiving = bridgeView({ id: "ber", name: "Berlin" }, { links: [link], allows: { ber: ["ams"] }, received: {}, runs: {} }, name);
  assert.deepEqual([receiving.status, receiving.sender.here, receiving.receiver.here, receiving.receiver.detail], ["Receiving", false, true, "Own clock, agents and memories"]);

  const paused = bridgeView({ id: "ams", name: "Amsterdam" }, { links: [{ ...link, state: "paused" }], allows: { ber: ["ams"] }, received: {}, runs: {} }, name);
  assert.deepEqual([paused.status, paused.sender.detail], ["Paused", "Paused · Sends nothing"]);

  // Without the receiver's own grant nothing crosses, whichever end looks: the sender waits and the receiver is asked.
  const asked = { links: [link], allows: {}, received: {}, runs: {} };
  const waiting = bridgeView({ id: "ams", name: "Amsterdam" }, asked, name), request = bridgeView({ id: "ber", name: "Berlin" }, asked, name);
  assert.deepEqual([waiting.status, waiting.receiver.detail, waiting.read, waiting.write], ["Waiting", "Not accepted yet · Keeps its own weather", "None", "None"]);
  assert.deepEqual([request.status, request.read, request.write], ["Request", "None", "None"]);
  // A paused link reads and writes nothing either.
  assert.deepEqual([paused.read, paused.write], ["None", "None"]);
});
