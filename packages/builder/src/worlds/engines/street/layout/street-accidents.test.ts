import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import type { ThroughFlow } from "../../../core/index.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { readMotion } from "./street-accident-record.ts";
import { streetAccidents } from "./street-accidents.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, prepareAccidentView, roadClock } from "./street-traffic-placement.ts";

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

test("after a jump of the clock the second car is far on its way, not at the crash with the tow truck", async () => {
  await prepareAccidentView(1, null);
  const road = { road: meta.road, signals: [] }, accidents = streetAccidents(road, streets, "town", 0, 15)!(flow, {}), hit = accidents[0]!, view = buildSessionRoadTraffic(road)!;
  const far = (seconds: number): number => {
    const moment = roadClock()({ renderTick: hit.tick + seconds / 15, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: { ...flow, road: { city: "paris", start: 0, seed: "town", accidents } } } });
    const car = appendRoadTrafficPoses(view, [], { seed: "town", ...moment }, [-1e6, 1e6, -1e6, 1e6], moment.tick, PEOPLE_SCALE, "city").find(p => p.id === hit.cars[1]!.id);
    return car ? (car.at![0]! - hit.impact[0]) * CITY_UNIT : Infinity;
  };
  assert.ok(far(80) < 10, "the second car still stands at 80 s");
  assert.ok(far(100) > 40, `only ${far(100).toFixed(0)} m away at 100 s`);
  assert.ok(far(134) > 200, `only ${far(134).toFixed(0)} m away at 134 s`);
});
