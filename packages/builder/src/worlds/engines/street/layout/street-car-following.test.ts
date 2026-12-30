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
      drivers.block(7, 0, angle, 2, 1, false, false, 0, undefined, true);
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
    drivers.block(7, 0, 0, 2, 1, false, false, 0, undefined, true);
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
    drivers.block(7, 0, 0, 2, 1, false, false, 0, undefined, true);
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
    drivers.block(6, 0, 0, 2, 1, false, false, 0, undefined, true);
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

test("a stopped car overlapped by an incident block stays in its lane instead of jumping sideways into oncoming traffic", () => {
  const drivers = roadDrivers();
  const car: Drive = { id: "queued", place: 0, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
    at: d => [d, 0, 0, 0], red: () => Infinity };
  drivers.begin(0);
  const pose = drivers.enter(car, 0, false);
  for (let t = 1; t <= 10; t++) {
    drivers.begin(t);
    drivers.block(pose.x + .4, 0, 0, 2.2, 1.0, false, false, 0, undefined, true);
    drivers.drive({ ...car, place: t });
    assert.ok(Math.abs(pose.swerve) < 0.1, `car must not jump sideways into oncoming lane, swerve=${pose.swerve}`);
  }
  for (let t = 11; t <= 22; t++) {
    drivers.begin(t);
    drivers.drive({ ...car, place: t });
  }
  assert.ok(pose.dist > 5, `car must resume cleanly once incident clears, dist=${pose.dist}`);
});

test("a car stopped behind an incident keeps delayed across a full slot wrap and drives away on reopening", () => {
  const drivers = roadDrivers();
  const length = 30;
  const car: Drive = { id: "wrapCar", place: 0, length, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
    at: d => [d, 0, 0, 0], red: () => Infinity };
  drivers.begin(0);
  const pose = drivers.enter(car, 0, false);
  // Hold behind incident long enough for place to pass +half, wrap to negative, pass 0 while stopped, and wrap negative again.
  for (let t = 1; t <= 50; t++) {
    drivers.begin(t);
    drivers.block(6, 0, 0, 2, 1, false, false, 0, undefined, true);
    drivers.drive({ ...car, place: t % length });
  }
  const stoppedAt = pose.dist;
  for (let t = 51; t <= 62; t++) {
    drivers.begin(t);
    drivers.drive({ ...car, place: t % length });
  }
  assert.ok(pose.dist > stoppedAt + 4, `expected wrapped car to resume immediately, dist ${stoppedAt} -> ${pose.dist}`);
});

test("hideOverlapping clears an already-hidden live car before a handed-off queue car enters", () => {
  const drivers = roadDrivers();
  const at = (d: number) => [d, 0, 0, 0] as const;
  const live: Drive = { id: "live", place: 10, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8, at, red: () => Infinity };
  const queued: Drive = { id: "queued", place: 10, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8, at, red: () => Infinity };
  drivers.begin(0);
  const livePose = drivers.enter(live, 10, false);
  drivers.begin(1);
  drivers.hideOverlapping(10.2, 0, 0, 2, .8, .08);
  const qPose = drivers.enter(queued, 10.2, false, 0, true);
  assert.equal(livePose.hidden, true);
  for (let t = 2; t <= 12; t++) {
    drivers.begin(t);
    drivers.drive({ ...queued, place: 10 + t });
  }
  assert.ok(qPose.dist > 14, `handed-off queue car must drive away cleanly, dist=${qPose.dist}`);
});

test("a departing front crash car overlapped at its rear by a wreck pulls forward cleanly", () => {
  const drivers = roadDrivers();
  const at = (d: number) => [d, 0, 0, 0] as const;
  const front: Drive = { id: "car1", place: 10, length: 300, pace: 2.5, long: 2.5, wide: .85, open: true, metre: .42, tickSeconds: .8, at, red: () => Infinity };
  drivers.begin(0);
  const pose = drivers.enter(front, 10, false, 0, true);
  for (let t = 0.5; t <= 10; t += 0.5) {
    drivers.begin(t);
    // Rear wreck sits 1.7u behind front car center, overlapping its rear bumper by ~0.7u (> one step).
    drivers.block(8.3, 0, 0, 2.0, .8, false, false, 0, undefined, true);
    drivers.drive({ ...front, place: pose.dist + 3 });
  }
  assert.ok(pose.dist > 20, `departing front car must pull away from rear wreck, dist=${pose.dist}`);
});

test("delayed cars merged side by side unlock once the incident clears", () => {
  const drivers = roadDrivers();
  const carA: Drive = { id: "delA", place: 0, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
    at: d => [d, 0, 0, 0], red: () => Infinity };
  const carB: Drive = { id: "delB", place: 0, length: 300, pace: 1, long: 2, wide: .8, open: false, metre: .42, tickSeconds: .8,
    at: d => [d, 0, .86, 0], red: () => Infinity };
  drivers.begin(0);
  // Two delayed cars merged side-by-side (closer than passPad) after an accident clears: tie-breaker must let one pull ahead.
  const a = drivers.enter(carA, 10, false, 0, true);
  const b = drivers.enter(carB, 9.7, false, 0, true);
  for (let t = 1; t <= 25; t++) {
    drivers.begin(t);
    drivers.drive({ ...carA, place: 10 + t, room: () => [-.1, .1, -.1, .1, -.1, .1] });
    drivers.drive({ ...carB, place: 9.7 + t, room: () => [-.1, .1, -.1, .1, -.1, .1] });
  }
  assert.ok(a.dist > 12 && b.dist > 11, `expected side-by-side delayed cars to unlock after incident ends, got a=${a.dist.toFixed(1)} b=${b.dist.toFixed(1)}`);
});
