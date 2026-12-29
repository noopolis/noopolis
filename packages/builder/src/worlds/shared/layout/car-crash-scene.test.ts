// What stands around a crash: cars behind stop with a gap, nobody stands in the way of the cars, pieces come to lie.
import assert from "node:assert/strict";
import { test } from "vitest";
import { clearOfCrash, crashDistance, crashPieces, crashPose, followCar } from "./car-crash-scene.ts";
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
