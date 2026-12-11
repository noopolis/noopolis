import { expect, test } from "vitest";
import { orbitAbout, sceneCamera, type Vec3 } from "../../../shared/layout/index.ts";
import type { BuildingPrism } from "../../../shared/three/index.ts";
import { followAngle, FollowCuts, orbitDuration } from "./street-follow-framing.ts";

const p: Vec3 = [0, .4, 0];
const camera = sceneCamera([-8, 8, -8, 8], 4, { yaw: 0, tilt: .5, zoom: 1, orbitPan: { x: 0, y: 0 } }, 800, 600, false, p);
function house(x: number, z: number): BuildingPrism {
  return { key: x + "/" + z, box: [x - 1, x + 1, z - 1, z + 1],
    ring: [[x-1,z-1], [x+1,z-1], [x+1,z+1], [x-1,z+1]], floor: 0, ceiling: 1.3, top: 8 };
}
test("a clear orbit preserves the subject's screen position and leaves all houses intact", () => {
  const shot = followAngle(camera, p, [p], [house(0, 3)], [0, 0]);
  expect(shot.hits.size).toBe(0);
  expect(shot.angle).not.toEqual([0, 0]);
  const framed = orbitAbout(camera, p, ...shot.angle).project(p);
  expect(framed.x).toBeCloseTo(camera.project(p).x);
  expect(framed.y).toBeCloseTo(camera.project(p).y);
  expect(followAngle(camera, p, [p], [house(.03, 3)], shot.angle).angle).toBe(shot.angle);
});

test("a blocker of the second walker also calls for a clear angle", () => {
  const other: Vec3 = [3, .4, 0], wall = house(3, 3);
  expect(followAngle(camera, p, [p], [wall], [0, 0]).angle).toEqual([0, 0]);
  const shot = followAngle(camera, p, [p, other], [wall], [0, 0]);
  expect(shot.angle).not.toEqual([0, 0]);
  expect(shot.score).toBe(0);
});

test("only a remaining blocker lowers to its first ceiling, holds through a missed sample, then rises", () => {
  const building = house(0, 0), neighbor = house(-4, -4);
  const hits = followAngle(camera, p, [p], [building, neighbor], [0, 0]).hits;
  expect([...hits]).toEqual([building]);
  const cuts = new FollowCuts();
  const height = (time: number, visible = true) => cuts.update(visible ? hits : new Set(), time).sections[0]?.height;
  expect(height(0)).toBe(8);
  expect(height(150)).toBeCloseTo(4.65);
  expect(height(300)).toBe(1.3);
  expect(height(500, false)).toBe(1.3);
  expect(height(600)).toBe(1.3);
  expect(height(850, false)).toBe(1.3);
  expect(height(1000, false)).toBeCloseTo(4.65);
  expect(height(1150, false)).toBeUndefined();
});

test("the wings of one house share a cut plane even when the blocker changes wings", () => {
  const whole = { key: 10, top: 9, parts: [{ key: 1, floor: 0 }, { key: 2, floor: 3 }] };
  const lower = { ...house(0, 0), key: 1, whole }, upper = { ...lower, key: 2, floor: 3 };
  const cuts = new FollowCuts();
  cuts.update(new Set([lower]), 0);
  expect(cuts.update(new Set([upper]), 150).sections[0]?.height).toBeCloseTo(5.15);
  expect(cuts.update(new Set([lower, upper]), 300).sections.map(s => s.height)).toEqual([1.3]);
});

test("a wide turn takes longer than a slight framing correction", () => {
  expect(orbitDuration([0, 0], [.05, .02])).toBe(300);
  expect(orbitDuration([0, 0], [1.57, 0])).toBeGreaterThan(1200);
});

test("the turn keeps a second walker inside the frame", () => {
  const other: Vec3 = [4, .4, -15];
  const turned = followAngle(camera, p, [p, other], [], [1.05, .55]);
  const view = orbitAbout(camera, p, ...turned.angle, turned.group.zoom, turned.group.x, turned.group.y);
  const projected = view.project(other);
  expect(projected.y).toBeGreaterThan(0);
  expect(projected.x).toBeLessThan(camera.w);
});
