import assert from "node:assert/strict";
import { test } from "vitest";
import { roadDrivers, type Drive } from "./street-car-following.ts";

test("even after a long wait drivers stay behind a wreck until clearance", () => {
  for (const angle of [0, Math.PI / 2, Math.PI]) {
    const drivers = roadDrivers();
    const car: Drive = { id: "car", place: 0, length: 300, pace: 1, long: 2, metre: .42, tickSeconds: .8,
      at: x => [x, 0, 0, 0], red: () => Infinity };
    drivers.begin(0);
    const pose = drivers.enter(car, 0, false);
    for (let tick = 1; tick <= 180; tick++) {
      drivers.begin(tick);
      drivers.block(7, 0, angle, 2);
      drivers.drive({ ...car, place: tick });
      assert.ok(pose.dist < 5.5);
    }
    assert.equal(pose.speed, 0);
    for (let tick = 181; tick < 200; tick++) {
      drivers.begin(tick);
      drivers.drive({ ...car, place: tick });
    }
    assert.ok(pose.dist > 8);
  }
});

test("repainting a paused accident replaces transient obstacles and keeps the drivers", () => {
  const drivers = roadDrivers();
  drivers.begin(20);
  drivers.enter({ id: "car", place: 0, length: 300, pace: 1, long: 2, metre: .42, tickSeconds: .8,
    at: x => [x, 0, 0, 0], red: () => Infinity }, 0, false);
  for (let i = 0; i < 50; i++) {
    drivers.block(7, 0, 0, 2);
    assert.ok(!drivers.free(7, 0, 1));
    drivers.begin(20);
    assert.ok(drivers.free(7, 0, 1));
    assert.ok(!drivers.free(0, 0, 1));
  }
});
