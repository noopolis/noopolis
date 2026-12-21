import { test } from "vitest";
import assert from "node:assert/strict";
import { gaitPoint, gaitKinds } from "./body-gait.ts";
import { animalStep } from "./animal-stride.ts";
import { createWalkGaitTracker } from "./walk-gait.ts";

for (const [species, wag, leg, stance, landings] of [
  ["horse", .2, .3825, .625, [0, .25, .5, .75]],
  ["cat", .25, .207, .625, [0, .2, .5, .7]],
  ["dog", 1, .34, .46, [0, .5, .5, 0]],
] as const) {
  test(species + " feet land on beat and stay planted in world space until toe-off", () => {
    for (const scale of [.38, 1, 1.54]) for (const [index, start] of landings.entries()) {
      const cycle = (species === "cat" ? 3.15 : 1.65) * leg * scale, x = index % 2 ? .23 : -.29, z = index < 2 ? -.08 : .08;
      function foot(time: number) {
        const distance = cycle * (start + time);
        const point = gaitPoint([x, 0, z], animalStep(distance, scale, leg, wag), [gaitKinds.trot, wag], leg);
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

test("cat hind paws track forepaw prints and the shoulder travels with the swinging limb", () => {
  const cat = [gaitKinds.trot, .25] as const, leg = .207, cycle = 3.15 * leg;
  const at = (phase: number, x: number, y: number, z: number) => gaitPoint([x, y, z], 2 + phase, cat, leg);
  for (const z of [-.057, .057]) {
    const hind = z < 0 ? 1 : 1.5, fore = hind - .8;
    const dx = at(hind, -.288, 0, z)[0]! + cycle * .8 - at(fore, .233, 0, z)[0]!;
    assert.ok(Math.abs(dx) < .01, "hind paw lands within one centimetre of the front mark");
    const shoulder = (u: number) => at(u, .19, .33, z)[0]!;
    assert.ok(shoulder(fore) - shoulder(fore + .55) > .035);
  }
  for (const p of [0, .18, .54, .87]) {
    const head = (u: number) => at(u, .47, .44, 0);
    assert.ok(Math.abs(head(p)[1]! - head(p + .5)[1]!) < 1e-8);
    assert.ok(Math.abs(head(p)[2]! + head(p + .5)[2]!) < 1e-8);
    assert.ok(Math.abs(at(p, -.54, .81, 0)[2]! - at(p + 1, -.54, .81, 0)[2]!) < 1e-8);
  }
  assert.ok(at(.11, .47, .44, 0)[1]! > at(.36, .47, .44, 0)[1]! + .012);
});

for (const [species, wag, leg] of [["cat", .25, .207], ["dog", 1, .34]] as const) {
  test(species + " abdomen stays continuous where opposite legs meet", () => {
    for (let frame = 0; frame < 32; frame++) {
      const at = (x: number, z: number) => gaitPoint([x, .83 * leg, z], 2 + frame / 32, [gaitKinds.trot, wag], leg);
      for (const [x, z] of [[.18, 0], [-.24, 0], [0, -.07], [0, .07]] as const) {
        const a = at(x || -.00001, z || -.00001), b = at(x || .00001, z || .00001);
        assert.ok(Math.hypot(...a.map((v, i) => v - b[i]!)) < .0003);
      }
    }
  });
}
