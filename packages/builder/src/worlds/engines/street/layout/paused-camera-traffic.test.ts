import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock } from "./street-traffic-placement.ts";

test("a camera that turns over a paused city does not run the traffic in anew at every picture", () => {
  const s = prepareSession(validateSociety(registryDocument("society/paris"))).input!.settings;
  const view = buildSessionRoadTraffic({ driveSide: s.trafficDriveSide, signals: s.trafficSignals, places: s.trafficPlaces, road: s.trafficRoad })!;
  const clock = roadClock(), through = { from: 0, every: 60, counts: { car: Array(16).fill(s.vehiclesByHour!.car?.[13] ?? 900) as number[] } };
  let steps = 0;
  const picture = (shift: number): Map<string, string> => {
    const road = clock({ renderTick: 120, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through } });
    const drivers = { ...road.drivers!, begin: (...at: Parameters<NonNullable<typeof road.drivers>["begin"]>) => { steps++; road.drivers!.begin(...at); } };
    const poses = appendRoadTrafficPoses(view, [], { seed: "paris", library: true, ...road, drivers },
      [-192 + shift, -32 + shift, -608, -448], road.tick, PEOPLE_SCALE, "city");
    return new Map(poses.flatMap((p) => p.id && p.at ? [[p.id, p.at.join()] as const] : []));
  };
  picture(0);
  const first = steps;
  let before = picture(1), moved = 0, kept = 0;
  for (let i = 2; i <= 16; i++) {
    const now = picture(i);
    for (const [id, at] of now) if (before.get(id) === at) kept++; else if (before.has(id)) moved++;
    before = now;
  }
  assert.ok(kept > 100, `${kept} cars stay in view`);
  assert.equal(moved, 0, "no car moves while the clock stands still");
  assert.ok(steps <= first * 2, `${steps} steps for 17 pictures, ${first} for the first`);
}, 60_000);
