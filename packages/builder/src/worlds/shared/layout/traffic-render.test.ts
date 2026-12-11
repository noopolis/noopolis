import assert from "node:assert/strict";
import { test } from "vitest";
import { eyeCamera, type Point } from "./scene-camera.ts";
import { trafficVisible } from "./traffic-render.ts";

const camera = eyeCamera([0, 1, 0], 0.4, 0.02, 49, 1280, 720);
// Moves from the eye along the view (ahead), across it (right) and down it.
const at = (ahead: number, right = 0, down = 0): Point =>
  [0, 1, 2].map((k) => [0, 1, 0][k]! - ahead * camera.front[k]! + right * camera.right[k]! + down * camera.down[k]!);
const body = (point: Point, radius = 3) => ({ at: point, scale: 1, mesh: { radius } });

test("an eye camera keeps a long body whose anchor has passed beside it while the body still reaches into view", () => {
  // A train's nose just behind the platform camera, its carriages stretching ahead along the track.
  assert.equal(trafficVisible(body(at(-0.5, 1.2)), camera), true);
});

test("an eye camera drops bodies wholly behind it, beyond its far plane or off to one side", () => {
  assert.equal(trafficVisible(body(at(10)), camera), true);
  assert.equal(trafficVisible(body(at(-5)), camera), false);
  assert.equal(trafficVisible(body(at(400)), camera), false);
  assert.equal(trafficVisible(body(at(10, 40)), camera), false);
  assert.equal(trafficVisible(body(at(10, 0, -40)), camera), false);
});

test("an eye camera drops a body too far off to span a few pixels, while a larger one there stays", () => {
  // About 790 pixels of focal length: a walker half a unit round spans six pixels some 130 units off.
  const deep = eyeCamera([0, 1, 0], 0.4, 0.02, 49, 1280, 720, 600);
  assert.equal(trafficVisible(body(at(100), .5), deep), true);
  assert.equal(trafficVisible(body(at(200), .5), deep), false);
  assert.equal(trafficVisible(body(at(200), 6), deep), true);
});
