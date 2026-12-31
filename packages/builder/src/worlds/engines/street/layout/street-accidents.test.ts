import assert from "node:assert/strict";
import { test } from "vitest";
import type { ThroughFlow } from "../../../core/index.ts";
import { readMotion } from "./street-accident-record.ts";
import { streetAccidents } from "./street-accidents.ts";

const points = Array.from({ length: 60 }, (_, i) => [i * 50, i % 2]);
// Red lights slow the cars down, so some would only be nudged from behind.
const lights = Array.from({ length: 10 }, (_, i) => ({ id: "light-" + i, node: 3 + i * 6, at: [150 + i * 300, 0, 0] as [number, number, number], poleAt: [152 + i * 300, 0, 2] as [number, number, number], heading: 0, cycleTicks: 6, openTicks: 3, offsetTicks: i % 6 }));
const meta = { signals: lights, road: { nodes: points.flat().join(","), links: points.slice(1).flatMap((_, i) => [i, i + 1]).join(","), signalNodes: Object.fromEntries(lights.map((light, i) => [light.node, i])) } };
const streets = { city: "paris", sections: points.map(() => "river"), names: { river: "River Street" } };
const flow: ThroughFlow = { from: 2760, every: 60, counts: { car: Array(16).fill(320), taxi: Array(16).fill(80) } };

test("every accident leaves a dent that shows on both cars", () => {
  const dents: number[] = [];
  for (let i = 0; i < 900; i++) for (const { motion } of streetAccidents(meta, streets, "dent" + i, 0, 15)!(flow, {}))
    for (const car of readMotion(motion).made.cars) dents.push(Math.max(...car.wreck.crush));
  assert.ok(dents.length > 20, `only ${dents.length} cars`);
  assert.ok(Math.min(...dents) >= .08, `a dent of ${Math.min(...dents).toFixed(3)} m`);
});
