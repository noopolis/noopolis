import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "vitest";
import { buildingChats } from "../src/simulation/live/index.ts";
import { branch, cafe, evidence } from "./branch-arm-test-support.ts";

test("rain in arm B starts after the moment and its delay, leaves the history and arm A dry as they were", async () => {
  const { trial, plan, result } = await branch(cafe(), 7 * 60 + 5, 30, { kind: "weather", sky: "rain", after: 5 });
  assert.equal(result.refused, undefined);
  assert.ok(trial.comparison.sameHistory, "no tick before the moment changes");
  const rain = (arm: "a" | "b") => trial.readings[arm].map((r) => [r.tick, r.needs.weather?.rain ?? NaN] as const);
  const starts = plan.at + 1 + 60, a = rain("a"), b = rain("b");
  assert.deepEqual(b.filter(([tick]) => tick < starts), a.filter(([tick]) => tick < starts), "the same sky until the rain starts");
  const wet = b.filter(([tick]) => tick > starts + 2);
  assert.ok(wet.length > 0 && wet.every(([, value]) => value >= 0.79), "it rains in B once it starts");
  assert.ok(a.every(([, value]) => value < 0.79), "arm A keeps its own weather");
  if (evidence) writeFileSync(evidence + "/cafe-rain.json", JSON.stringify({ plan, starts, a: a.filter((_, i) => i % 60 === 0), b: b.filter((_, i) => i % 60 === 0), first: trial.comparison.first }, null, 2));
}, 300_000);

test("a building chat message in arm B reaches only that household's phones", async () => {
  const town = cafe(), chat = buildingChats(town)[0]!;
  const { trial } = await branch(town, 7 * 60 + 5, 30, { kind: "message", text: "Coffee is on me today.", sender: "City newsroom", after: 5, minutes: 5, channel: "chat", building: chat.building });
  assert.deepEqual(trial.transmissions.a, []);
  const delivered = trial.transmissions.b.filter((e) => e.kind === "transmission.delivered");
  assert.deepEqual(delivered.map((e) => e.actor).sort(), [...chat.members].sort(), "to every phone in the chat and no one else");
  assert.ok(delivered.every((e) => (e.payload.value as { place?: string }).place === "phone"));
  if (evidence) writeFileSync(evidence + "/cafe-chat.json", JSON.stringify({ chat, kinds: trial.transmissions.b.map((e) => e.kind + " " + e.actor) }, null, 2));
}, 300_000);
