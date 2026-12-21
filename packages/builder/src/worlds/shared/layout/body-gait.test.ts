import { test } from "vitest";
import assert from "node:assert/strict";
import { gaitKinds, gaitPoint, robotGait } from "./body-gait.ts";
import { baristaTasks } from "./barista-gait.ts";
import { trafficPoint } from "./traffic-render.ts";
import { walkArmSwing, walkFootLift, walkLegSwing, walkStepBob } from "./walk-gait.ts";
import type { Point } from "./scene-camera.ts";

// The robot walk as it was before looks: every robot must stride exactly as before.
function robotWalk([x = 0, y = 0, z = 0]: Point, s: number): Point {
  const armMask = Math.abs(z) >= .228 && y >= .36 ? 1 : 0;
  const legs = Math.min(1, Math.max(0, (.44 - y) / .36)) * (1 - armMask);
  const arms = armMask ? Math.min(1, Math.max(0, (.78 - y) / .34)) : 0;
  const legSwing = legs * Math.sign(z) * s, armSwing = -arms * Math.sign(z) * s;
  const bob = Math.min(1, Math.max(0, (y - .32) / .14)) * walkStepBob * Math.abs(s);
  return [x + walkLegSwing * legSwing + walkArmSwing * armSwing, y + walkFootLift * Math.max(0, legSwing) + bob, z];
}

const points: Point[] = [[0, .1, .1], [.05, .3, -.13], [0, .5, .25], [0, .7, -.3], [.1, 1, 0], [-.2, .02, .4]];

test("the robot walks exactly as before, with or without a gait", () => {
  for (const s of [-1, -.4, 0, .3, 1]) for (const p of points) {
    assert.deepEqual(gaitPoint(p, s, robotGait), robotWalk(p, s));
    assert.deepEqual(gaitPoint(p, s, undefined), robotWalk(p, s));
  }
  const placed = trafficPoint([0, .1, .1], { at: [1, 0, 2], scale: 1, turn: [1, 0], step: .5 });
  const [x = 0, y = 0] = robotWalk([0, .1, .1], .5);
  assert.deepEqual(placed, [1 + x, y, 2.1]);
});

test("every gait matches its neutral pose at rest and moves in its active phase", () => {
  for (const kind of Object.values(gaitKinds)) {
    // A counter bot at task 1 is grinding even at the middle of its stroke.
    const tune = kind === gaitKinds.barista ? baristaTasks.idle : 1;
    for (const p of points) assert.deepEqual(gaitPoint(p, 0, [kind, tune]).map((n) => Math.round(n * 1e9) / 1e9), p.map((n) => Math.round(n * 1e9) / 1e9));
    for (const active of new Set([tune, 1])) assert.ok(points.some((p) => gaitPoint(p, .8, [kind, active]).some((n, i) => Math.abs(n - p[i]!) > 1e-3)), "gait " + kind + " moves");
  }
});

test("a trot swings diagonal legs together and a tail wags", () => {
  const trot = [gaitKinds.trot, 1] as const;
  const frontLeft = gaitPoint([.3, 0, .1], 1, trot)[0]! - .3, backRight = gaitPoint([-.3, 0, -.1], 1, trot)[0]! + .3;
  const frontRight = gaitPoint([.3, 0, -.1], 1, trot)[0]! - .3;
  assert.ok(frontLeft > 0 && Math.abs(frontLeft - backRight) < 1e-9 && frontRight < 0);
  assert.ok(gaitPoint([-.6, .45, 0], 1, trot)[2]! > .1);
});

test("a low brush tail wags as one piece instead of splitting into the rear legs", () => {
  const trot = [gaitKinds.trot, 1] as const;
  const left = gaitPoint([-.65, .12, .02], 1, trot), right = gaitPoint([-.65, .12, -.02], 1, trot);
  assert.deepEqual(left.slice(0, 2), right.slice(0, 2));
  assert.ok(right[2]! > .1);
  const wrist = gaitPoint([.2, .18, .1], 1, trot), hock = gaitPoint([-.2, .18, -.1], 1, trot);
  assert.ok(wrist[0]! - .2 > hock[0]! + .2);
});

test("a person swings only the arms past its shoulder line and never the head", () => {
  const person = [gaitKinds.person, .3] as const;
  assert.notDeepEqual(gaitPoint([0, .6, .31], 1, person), [0, .6, .31]);
  // The torso does not swing; it only turns a little against the hips, keeping its shape.
  const chest = gaitPoint([0, .6, .2], 1, person);
  assert.ok(Math.abs(chest[0]!) < .012 && Math.abs(Math.hypot(chest[0]!, chest[2]!) - .2) < 1e-9, `the chest turns, never swings: ${chest}`);
  assert.equal(gaitPoint([.05, .95, .3], 1, person)[0], .05);
  assert.ok(gaitPoint([0, .1, .1], 1, person)[0]! * gaitPoint([0, .1, -.1], 1, person)[0]! < 0);
});

test("a four-legged walk swings only what stands below the model's own legs, short legs in short steps", () => {
  const trot = [gaitKinds.trot, 0] as const, short = .13;
  // A short-legged dog's chest at 0.2 rides over its legs, though a frame without a leg height would swing it.
  const chest: Point = [.2, .2, .05];
  assert.equal(gaitPoint(chest, 1, trot, short)[0], gaitPoint(chest, -1, trot, short)[0]);
  assert.notEqual(gaitPoint(chest, 1, trot)[0], gaitPoint(chest, -1, trot)[0]);
  // Its paw steps in proportion to its legs, and the default frame walks as before.
  const paw: Point = [.2, .01, .05];
  const stride = (legs?: number): number => (gaitPoint(paw, 1, trot, legs)[0] ?? 0) - (gaitPoint(paw, -1, trot, legs)[0] ?? 0);
  assert.ok(Math.abs(stride(short) / stride(.3) - short / .3) < .02, "stride follows leg height");
  assert.deepEqual(gaitPoint(paw, .5, trot, .3), gaitPoint(paw, .5, trot));
});
