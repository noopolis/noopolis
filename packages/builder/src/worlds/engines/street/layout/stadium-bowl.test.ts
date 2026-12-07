import assert from "node:assert/strict";
import { test } from "vitest";
import { bowlFrame, bowlSpectator, FLAVIAN_BOWL, inArena, publicArch } from "./stadium-bowl.ts";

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

test("a full-house frame stays inside a 60 fps budget", () => {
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
