import { benchmarksEnabled } from "../../../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { bowlFrame, bowlHouse, bowlSpectator, FLAVIAN_BOWL, inArena, publicArch } from "./stadium-bowl.ts";

test("a full house sits on the cited tiers, outside the arena, facing inward", () => {
  const plan = FLAVIAN_BOWL;
  assert.equal(plan.seated, 45000);
  assert.equal(plan.outerA, 188);
  assert.equal(plan.arenaA, 86);
  const tierY = new Map(plan.tiers.map((tier) => [tier.id, tier]));
  for (let i = 0; i < 400; i++) {
    const pose = bowlSpectator(plan, i * 97, 1);
    assert.equal(pose.seated, true);
    assert.equal(inArena(plan, pose.x, pose.z), false, pose.id);
    const tier = tierY.get(pose.tier);
    assert.ok(tier, pose.tier);
    assert.ok(pose.y >= tier.y0 - 0.01 && pose.y <= tier.y1 + 0.01, `${pose.tier} y ${pose.y}`);
    const inward = Math.atan2(-pose.z, -pose.x);
    const turn = Math.atan2(Math.sin(pose.heading - inward), Math.cos(pose.heading - inward));
    assert.ok(Math.abs(turn) < 0.2, "faces the arena");
  }
});

test("climbers stay on the radial stair and off the arena", () => {
  const plan = FLAVIAN_BOWL;
  for (let i = 0; i < 80; i++) {
    const seat = bowlSpectator(plan, i * 500, 1);
    const mid = bowlSpectator(plan, i * 500, 0.45);
    assert.equal(mid.seated, false);
    assert.equal(inArena(plan, mid.x, mid.z), false);
    assert.ok(mid.y > 0 && mid.y < seat.y);
    const arch = publicArch(plan, i * 500);
    assert.notEqual(arch % (plan.arches / 4), 0);
  }
});

test("a show hour counts tens of thousands seated and people still on the stairs", () => {
  const house = bowlFrame(FLAVIAN_BOWL, 0.9, 200);
  assert.equal(house.seated, 40500);
  assert.equal(house.onStairs, 4500);
  assert.equal(house.standing, 0);
  assert.ok(house.drawn.some((pose) => pose.seated));
  assert.ok(house.drawn.some((pose) => !pose.seated));
  assert.ok(house.drawn.filter((pose) => pose.seated).every((pose) => !inArena(FLAVIAN_BOWL, pose.x, pose.z)));
});

test("nobody above the ground stands outside the outer wall", () => {
  // The facade's attic walkway already stops at 0.92 of the outer ellipse. Past that is the wall and its cornice.
  const rim = 0.92;
  const outside = bowlHouse(FLAVIAN_BOWL).filter((pose) => {
    if (pose.y <= 0.3) return false;
    const nx = pose.x / (FLAVIAN_BOWL.outerA / 2);
    const nz = pose.z / (FLAVIAN_BOWL.outerB / 2);
    return nx * nx + nz * nz > rim * rim;
  });
  assert.equal(outside.length, 0, `${outside.length} on the exterior, first ${outside[0]?.id ?? ""}`);
});

test("the drawn house packs the tiers and keeps the arena and the stairs apart", () => {
  const house = bowlHouse(FLAVIAN_BOWL);
  const seated = house.filter((pose) => pose.seated);
  const stairs = house.filter((pose) => pose.tier === "stair");
  const gates = house.filter((pose) => pose.tier === "vomitorium");
  assert.ok(seated.length > 4000, `seated drawn ${seated.length}`);
  assert.ok(stairs.length > 40);
  assert.ok(gates.length > 16);
  for (const pose of house) {
    assert.equal(inArena(FLAVIAN_BOWL, pose.x, pose.z), false, pose.id);
    if (pose.seated) assert.ok(pose.y >= 4);
    else assert.ok(pose.y > 0 && pose.y < 40);
  }
});

test.skipIf(!benchmarksEnabled())("walking a packed house stays within the frame budget", () => {
  const house = bowlHouse(FLAVIAN_BOWL);
  const samples: number[] = [];
  for (let i = 0; i < 20; i++) {
    const t0 = performance.now();
    let n = 0;
    for (const pose of house) n += pose.seated ? 1 : 0;
    samples.push(performance.now() - t0);
    assert.ok(n > 4000);
  }
  samples.sort((a, b) => a - b);
  const p95 = samples[Math.floor(samples.length * 0.95)]!;
  assert.ok(p95 < 16.7, `house walk p95 ${p95.toFixed(2)} ms`);
});

test.skipIf(!benchmarksEnabled())("a full-house frame stays inside a 60 fps budget", () => {
  const samples: number[] = [];
  for (let i = 0; i < 60; i++) {
    const t0 = performance.now();
    const house = bowlFrame(FLAVIAN_BOWL, 0.9, 200);
    samples.push(performance.now() - t0);
    assert.equal(house.seated, 40500);
  }
  samples.sort((a, b) => a - b);
  const p95 = samples[Math.floor(samples.length * 0.95)]!;
  const max = samples[samples.length - 1]!;
  assert.ok(p95 < 16.7, `p95 ${p95.toFixed(2)} ms`);
  assert.ok(max < 100, `max ${max.toFixed(2)} ms`);
});
