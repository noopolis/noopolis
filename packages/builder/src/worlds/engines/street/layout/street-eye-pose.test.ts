import assert from "node:assert/strict";
import { test } from "vitest";
import { eyeAim } from "./street-eye-pose.ts";

const desk = { name: "counter", id: "reception/desk", at: [10, .14, 10] }, plant = { name: "plant", at: [12, .14, 6] };
const DESKS = ["reception/desk", "ops/desk"];
const bearing = (from: readonly number[], to: readonly number[], yaw: number): number => {
  const want = Math.atan2(-(to[0]! - from[0]!), -(to[2]! - from[2]!));
  return Math.abs(Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)));
};

test("the eye stands beyond the desk, away from the plant, and sees both", () => {
  const aim = eyeAim([plant, desk], DESKS, "plant", 1);
  assert.ok(aim);
  assert.ok(Math.hypot(aim.at[0] - 10, aim.at[2] - 10) > 3, "back from the desk");
  assert.ok(Math.hypot(aim.at[0] - 12, aim.at[2] - 6) > Math.hypot(10 - 12, 10 - 6), "the plant is farther than the desk");
  assert.ok(bearing(aim.at, desk.at, aim.yaw) < .5 && bearing(aim.at, plant.at, aim.yaw) < .5, "both within the view's middle");
  assert.ok(aim.tilt > 0 && aim.tilt < .5, "looks slightly down");
});

test("distances follow the world's metre", () => {
  const big = eyeAim([plant, desk], DESKS, "plant", 2), small = eyeAim([plant, desk], DESKS, "plant", 1);
  assert.ok(big && small);
  assert.ok(Math.hypot(big.at[0] - 10, big.at[2] - 10) > Math.hypot(small.at[0] - 10, small.at[2] - 10) * 1.9);
});

test("a floor without a desk or a plant, or with them on one spot or too far apart, gives no stance", () => {
  assert.equal(eyeAim([desk], DESKS, "plant", 1), undefined);
  assert.equal(eyeAim([plant], DESKS, "plant", 1), undefined);
  assert.equal(eyeAim([desk, { name: "plant", at: [10, 0, 10] }], DESKS, "plant", 1), undefined);
  assert.equal(eyeAim([desk, { name: "plant", at: [80, 0, 10] }], DESKS, "plant", 1), undefined);
});

test("the plant nearest the desk is the one watched", () => {
  const aim = eyeAim([{ name: "plant", at: [40, 0, 40] }, plant, desk], DESKS, "plant", 1);
  assert.ok(aim && bearing(aim.at, plant.at, aim.yaw) < .5);
});

test("the ops console stands in for a front desk where there is no reception", () => {
  const console_ = { name: "desk", id: "ops/desk", at: [10, .15, 10] };
  assert.ok(eyeAim([plant, console_], DESKS, "plant", 1));
});
