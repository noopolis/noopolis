import assert from "node:assert/strict";
import { test } from "vitest";
import { roadDrivers, type Drive } from "./street-car-following.ts";

test("even after a long wait drivers stay behind a wreck until clearance", () => {
  for (const angle of [0, Math.PI / 2, Math.PI]) {
    const drivers = roadDrivers();
    const car: Drive = { id: "car", place: 0, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
      at: x => [x > 270 ? x - 300 : x, 0, 0, 0], red: () => Infinity };
    drivers.begin(0);
    const pose = drivers.enter(car, 0, false);
    const rear = { ...car, id: "rear", place: -4 };
    const next = drivers.enter(rear, -4, false);
    for (let tick = 1; tick <= 180; tick++) {
      drivers.begin(tick);
      drivers.block(7, 0, angle, 2, 1, false, false, 0, true);
      drivers.drive({ ...car, place: tick });
      drivers.drive({ ...rear, place: tick - 4 });
      assert.ok(pose.dist < 5.5);
      assert.ok(next.x <= pose.x - 2);
    }
    assert.equal(pose.speed, 0);
    assert.equal(next.speed, 0);
    for (let tick = 181; tick < 200; tick++) {
      drivers.begin(tick);
      drivers.drive({ ...car, place: tick });
      drivers.drive({ ...rear, place: tick - 4 });
    }
    assert.ok(pose.dist > 8);
    assert.ok(next.x > 5);
  }
});

test("repainting a paused accident replaces transient obstacles and keeps the drivers", () => {
  const drivers = roadDrivers();
  drivers.begin(20);
  drivers.enter({ id: "car", place: 0, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
    at: x => [x > 270 ? x - 300 : x, 0, 0, 0], red: () => Infinity }, 0, false);
  for (let i = 0; i < 50; i++) {
    drivers.block(7, 0, 0, 2, 1, false, false, 0, true);
    assert.ok(!drivers.free(7, 0, 0, 2, .8));
    drivers.begin(20);
    assert.ok(drivers.free(7, 0, 0, 2, .8));
    assert.ok(!drivers.free(0, 0, 0, 2, .8));
  }
});

test("queuing behind an incident never disables cross-street deadlock swerving afterwards", () => {
  const drivers = roadDrivers();
  const carA: Drive = { id: "carA", place: 0, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
    at: d => [d, 0, 0, 0], red: () => Infinity };
  const carB: Drive = { id: "carB", place: 0, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
    at: d => [4, 0, d - 10, Math.PI / 2], red: () => Infinity };
  drivers.begin(0);
  const a = drivers.enter(carA, 0, false);
  // Hold carA behind an incident block so it queues and stops.
  for (let t = 1; t <= 8; t++) {
    drivers.begin(t);
    drivers.block(7, 0, 0, 2, 1, false, false, 0, true);
    drivers.drive({ ...carA, place: t });
  }
  assert.equal(a.speed, 0);
  // Incident clears, carA is stopped at a red light across the junction, and cross-street carB arrives.
  const b = drivers.enter(carB, 4, false);
  for (let t = 9; t <= 35; t++) {
    drivers.begin(t);
    drivers.drive({ ...carA, place: t, red: () => 0 });
    drivers.drive({ ...carB, place: 4 + (t - 8) });
  }
  // Cross-street carB must swerve past stopped carA instead of deadlocking forever.
  assert.ok(b.dist > 14, `expected cross-street car to clear junction, got dist=${b.dist}`);
});

test("a car delayed by an incident keeps moving if its slot wraps while waiting at a red light", () => {
  const drivers = roadDrivers();
  const length = 40;
  const car: Drive = { id: "delayedCar", place: 0, length, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
    at: d => [d, 0, 0, 0], red: () => Infinity };
  drivers.begin(0);
  const pose = drivers.enter(car, 0, false);
  // Hold behind incident until place wraps well ahead of car (delayed = true).
  for (let t = 1; t <= 12; t++) {
    drivers.begin(t);
    drivers.block(6, 0, 0, 2, 1, false, false, 0, true);
    drivers.drive({ ...car, place: t % length });
  }
  // Incident clears while red signal holds the car as place passes +half and wraps to negative off.
  for (let t = 13; t <= 28; t++) {
    drivers.begin(t);
    drivers.drive({ ...car, place: t % length, red: () => 0 });
  }
  const distAtGreen = pose.dist;
  // Light turns green while off < 0 (slot wrapped behind): car must accelerate forward, not freeze.
  for (let t = 29; t <= 36; t++) {
    drivers.begin(t);
    drivers.drive({ ...car, place: t % length, red: () => Infinity });
  }
  assert.ok(pose.dist > distAtGreen + 4, `expected delayed car to move on green, dist ${distAtGreen} -> ${pose.dist}`);
});
