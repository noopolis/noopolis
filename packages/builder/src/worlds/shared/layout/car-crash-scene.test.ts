// What stands around a crash: cars behind stop with a gap, nobody stands in the way of the cars, pieces come to lie.
import assert from "node:assert/strict";
import { test } from "vitest";
import { clearOfCrash, crashDistance, crashPieces, crashPose, crashStains, followCar } from "./car-crash-scene.ts";
import { crash } from "./car-crash.ts";
import type { CarBody } from "./car-shell.ts";

const body: CarBody = { half: .81, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
const run = crash({ cars: [{ body, at: [0, -8], heading: 0, speed: 12.5 }, { body, at: [0, 0], heading: 0, speed: 0 }], seed: 9 });

test("a car behind brakes at once and waits with a gap to the wreck", () => {
  const end = (t: number): number => crashPose(run, 0, t).z + body.tail, pace = (t: number): number => (end(t + .02) - end(t)) / .02;
  for (const distance of [16, 22, 40]) {
    const track = followCar({ at: -8 - distance, speed: 12.5, nose: body.nose }, end, pace, 14);
    let least = Infinity;
    track.forEach((z, i) => { least = Math.min(least, end(i / 60) - z - body.nose); });
    const last = track.at(-1)!, gap = end(14) - last - body.nose;
    assert.ok(least > .4, `${distance} m behind it comes to ${least.toFixed(2)} m`);
    assert.ok(gap > 1.2 && gap < 4.5 && last - track.at(-30)! < .1, `it waits ${gap.toFixed(2)} m behind`);
  }
});

test("people stay three metres away from every place the cars pass", () => {
  const places = Array.from({ length: 400 }, (_, i) => [(i % 20 - 10) * .9, Math.floor(i / 20) * .9 - 8] as const), clear = clearOfCrash(run, [body, body], places);
  assert.ok(clear.length > 20 && clear.length < places.length);
  for (const [x, z] of clear) for (let t = 0; t < run.rest; t += .1) for (const i of [0, 1]) { const p = crashPose(run, i, t); assert.ok(Math.hypot(p.x - x, p.z - z) > 3); }
  assert.equal(crashDistance(run, [body, body], 0, 0), 0);
});

test("the pieces fly from the car, come to lie on the road and are the same each time", () => {
  const pieces = crashPieces(run, [body, body]);
  assert.ok(pieces.length > 60 && pieces.length < 1200, String(pieces.length));
  assert.deepEqual(crashPieces(run, [body, body]), pieces);
  for (const { from, to, start } of pieces) assert.ok(start >= run.contact && to[1] < .05 && Math.hypot(to[0] - from[0], to[2] - from[2]) < 14);
});

test("riders are thrown into their belts for a moment and sit back again; the one that is hit from behind goes back first", () => {
  const wall = crash({ cars: [{ body, at: [0, -8], heading: 0, speed: 13 }], things: [{ at: [0, 1], half: [4, 1], heading: 0 }], seed: 5 }), ahead = (made: typeof run, i: number, t: number): number => crashPose(made, i, made.contact + t).jerk[0];
  const times = Array.from({ length: 60 }, (_, i) => i / 60), far = times.map((t) => ahead(wall, 0, t)), most = Math.max(...far);
  assert.ok(most > .1 && most <= .24 && far.indexOf(most) / 60 < .2, `${most.toFixed(2)} m ahead after ${far.indexOf(most) / 60} s`);
  assert.ok(Math.abs(ahead(wall, 0, .9)) < .02 && Math.abs(ahead(wall, 0, -.2)) < .002);
  assert.ok(times.find((t) => ahead(run, 1, t) < -.01)! < (times.find((t) => ahead(run, 1, t) > .01) ?? 1));
});

test("a stain grows only under a front pushed in as far as the radiator", () => {
  const into = (speed: number) => { const made = crash({ cars: [{ body, at: [0, -8], heading: 0, speed }], things: [{ at: [0, 1], half: [4, 1], heading: 0 }], seed: 5 }); return { made, stains: crashStains(made, [body]) }; };
  const { made, stains: [stain] } = into(13), end = crashPose(made, 0, made.rest);
  assert.ok(stain!.start > made.contact && Math.abs(stain!.at[0] - end.x) < .5 && stain!.at[1] > end.z + .6 && stain!.at[1] < end.z + body.nose);
  assert.equal(into(5).stains.length, 0);
});

test("a fast slot reaching a stopped van brakes before the short remaining gap", () => {
  const follow = followCar({ at: -11, speed: 13.75, nose: 2.35 }, () => -2.965, () => 0, 40);
  assert.ok(follow.every((x, i) => (i === 0 || x >= follow[i - 1]!) && x + 2.35 + 1.8 < -2.965));
});
