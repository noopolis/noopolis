import { expect, test } from "vitest";
import { eyeCamera, sceneCamera, type SceneCamera, type Vec3 } from "./scene-camera.ts";
import { followSightline, cutAt } from "./sightline.ts";

const center: Vec3 = [0, 1, 0];
const pose = { yaw: 0, tilt: .4, zoom: 1, orbitPan: { x: 0, y: 0 } };
const street = sceneCamera([-6, 6, -6, 6], 4, pose, 1440, 900);

function sampled(camera: SceneCamera, p: Vec3): boolean {
  const cut = followSightline(camera, center, .7), { x, y, depth } = camera.project(p);
  return cutAt(cut, camera, x, y, depth);
}

test("only the foreground section of a wall opens, leaving the rear wall and pavement intact", () => {
  expect(sampled(street, [0, 2, 3])).toBe(true);
  expect(sampled(street, [3, 2, 3])).toBe(false);
  expect(sampled(street, [0, 1, -3])).toBe(false);
  expect(sampled(street, [0, 0, 2])).toBe(false);
});

test("the section narrows at its sill as the resident passes a low roof", () => {
  expect(sampled(street, [1, .67, 1])).toBe(false);
  expect(sampled(street, [1, .94, 1])).toBe(true);
});

test("a corner crossing the edge uncovers a continuous strip of the same wall", () => {
  const edge = followSightline(street, center, .7).radius;
  const points = [-.02, -.01, 0, .01, .02].map(dx => sampled(street, [edge + dx, 1 + 3 * street.front[1], 3 * street.front[2]]));
  expect(points.slice(0, 2)).toEqual([true, true]);
  expect(points.slice(-2)).toEqual([false, false]);
  expect(points.filter((v, i) => i && v !== points[i - 1])).toHaveLength(1);
});

test("the section follows an off-center sightline in perspective", () => {
  const camera = eyeCamera([1, 2, 8], 0, .1, 60, 1440, 900);
  expect(sampled(camera, [.5, 1.5, 4])).toBe(true);
  expect(sampled(camera, [3, 1.5, 4])).toBe(false);
  expect(sampled(camera, [-.5, .5, -4])).toBe(false);
});
