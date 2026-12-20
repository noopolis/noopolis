import assert from "node:assert/strict";
import { test } from "vitest";
import { cancelTransmission, compileTransmissions, scheduleTransmission, transmissionProblem, transmissionQueue, type Transmission } from "./live-transmission-schedule.ts";

const tv: Transmission = { id: "evening-news", channel: "tv", at: "19:00", text: "At 20:00, clap for the medics.", sender: "City newsroom" };
const chat: Transmission = { id: "stairwell", channel: "chat", at: "18:30", building: "home-a", text: "Balconies at 20:00.", sender: "Residents' association" };

test("the queue keeps valid items earliest first, and add and cancel change only their own item", () => {
  const saved = { liveSession: { transmissions: [tv, { ...chat, at: "25:00" }, chat, { id: "x" }] } };
  assert.deepEqual(transmissionQueue(saved).map((t) => t.id), ["stairwell", "evening-news"]);
  assert.deepEqual(transmissionQueue({}), []);
  const moved = scheduleTransmission([tv, chat], { ...tv, at: "18:00" });
  assert.deepEqual(moved.map((t) => [t.id, t.at]), [["evening-news", "18:00"], ["stairwell", "18:30"]]);
  assert.deepEqual(cancelTransmission(moved, "evening-news"), [chat]);
  assert.throws(() => scheduleTransmission([], { ...tv, channel: "chat" }), /building chat/);
  assert.match(transmissionProblem({ ...tv, extra: 1 }) ?? "", /unknown/);
});

test("placing the queue on the clock gives due ticks and audiences from the residents' homes", () => {
  const homes = new Map([["a1", "home-a"], ["b1", "home-b"], ["a2", "home-a"]]);
  const [first, second] = compileTransmissions([chat, { ...tv, minutes: 3 }], homes, { startMinute: 18 * 60, minutesPerTick: 2 });
  assert.deepEqual([first!.tick, first!.until, first!.audience.map((a) => a.person)], [15, 16, ["a1", "a2"]]);
  assert.deepEqual([second!.tick, second!.until, second!.audience.length], [30, 32, 3]);
  assert.throws(() => compileTransmissions([tv], homes, { startMinute: 20 * 60, minutesPerTick: 1 }), /before the session starts/);
  assert.throws(() => compileTransmissions([{ ...chat, building: "home-z" }], homes, { startMinute: 0, minutesPerTick: 1 }), /building with residents/);
});
