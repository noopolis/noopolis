import { test } from "vitest";
import assert from "node:assert/strict";
import { gaitPoint, gaitKinds } from "./body-gait.ts";
import { animalStep } from "./animal-stride.ts";
import { createWalkGaitTracker } from "./walk-gait.ts";

for (const [species, wag, leg, stance, landings] of [
  ["horse", .2, .3825, .625, [0, .25, .5, .75]],
  ["cat", .25, .207, .625, [0, .25, .5, .75]],
  ["dog", 1, .34, .46, [0, .5, .5, 0]],
] as const) {
  test(species + " feet land on beat and stay planted in world space until toe-off", () => {
    for (const scale of [.38, 1, 1.54]) for (const [index, start] of landings.entries()) {
      const cycle = 1.65 * leg * scale, x = index % 2 ? .23 : -.29, z = index < 2 ? -.08 : .08;
      function foot(time: number) {
        const distance = cycle * (start + time);
        const point = gaitPoint([x, 0, z], animalStep(distance, scale, leg), [gaitKinds.trot, wag], leg);
        return [distance + point[0]! * scale, point[1]!, point[2]!] as const;
      }
      const root = foot(0);
      for (let frame = 1; frame <= 32; frame++) {
        const [ahead, up, side] = foot(stance * frame / 32);
        assert.ok(Math.abs(ahead - root[0]) < 1e-8 && up < 1e-8 && side === z);
      }
      assert.ok(foot(-.04)[1] > 0 && foot(stance + .04)[1] > 0);
      assert.ok(foot((1 + stance) / 2)[1] > .2 * leg);
    }
  });
}

test("actual street travel survives the robot phase cap, pause and teleport", () => {
  const tracker = createWalkGaitTracker();
  const walk = (x: number) => tracker.sample("dog", { mode: "walk", at: [x, 0, 0], moving: true, stride: .1 });
  walk(0);
  walk(.7);
  walk(.7);
  assert.ok(Math.abs(tracker.distanceOf("dog") - .8) < 1e-9);
  walk(20);
  assert.equal(tracker.distanceOf("dog"), .1);
});
