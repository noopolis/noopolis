import { test, expect } from "vitest";
import { BAR, MODEL_PER_METRE, brewDuration, brewPose, outlet, STAFF_TO_COUNTER } from "../layout/index.ts";
import { trafficInstances } from "./traffic-models.ts";
import { baristaMesh } from "./barista-parts.ts";

const frame = (time: number, trial = false) => ({ time, trial, blend: 1, front: Math.PI / 2, origin: [0, 0, 0] as [number, number, number] });
const parts = (time: number, trial = false) => trafficInstances([{ id: "crema", mode: "walk", at: [0, 0, 0], barista: frame(time, trial) }],
  "modern", {}, undefined, () => "counter-bot");
const at = (time: number, trial = false) => brewPose(frame(time, trial));

test("tools follow the kit contacts and the drink ends on the pass", () => {
  expect(at(5).basket[0]).toBe(BAR.grinder);
  expect(at(9).tamp[1]).toBeLessThan(at(8).tamp[1]);
  expect(at(12).twist).not.toBe(at(13).twist);
  const shot = at(16);
  for (const axis of [0, 2] as const) {
    expect(shot.cup[axis]).toBe(outlet[axis]);
    expect(shot.basket[axis]).toBe(outlet[axis]);
  }
  expect(at(26).pitcher[0]).toBeCloseTo(BAR.machine + .36);
  expect(at(32).pour).toBe(1);
  expect(at(42).cup).toEqual([BAR.pass, BAR.work, STAFF_TO_COUNTER - .21]);
  expect(at(42).bread[1]).toBe(BAR.work);
  expect(at(37, true).sample).toBe(1);
  expect(at(4, true).adjust).not.toBe(0);
});

test.each([true, false])("planted foot and fixed length links, trial %s", trial => {
  let prev = at(0, trial), longest = 0, shortest = 1, maxJump = 0;
  for (let i = 1; i <= brewDuration * 30; i++) {
    const t = i / 30, pose = at(t, trial);
    const jump = Math.max(...([pose.left, pose.right, pose.root] as const).map((p, j) =>
      Math.hypot(...p.map((x, a) => x - [prev.left, prev.right, prev.root][j]![a]!))));
    maxJump = Math.max(jump, maxJump);
    expect(Math.min(pose.foot(-1)[1], pose.foot(1)[1])).toBeCloseTo(.091, 5);
    for (const part of parts(t, trial)) if (part.mesh === baristaMesh("arm") || part.mesh === baristaMesh("leg")) {
      longest = Math.max(longest, part.scale);
      shortest = Math.min(shortest, part.scale);
    }
    prev = pose;
  }
  expect(prev.basket).toEqual(at(0).basket);
  expect(longest / shortest).toBeLessThan(1.02);
  expect(maxJump).toBeLessThan(.08);
});

test("interrupting a tasting returns the tools and hands to the next order's starting pose", () => {
  const end = brewPose({ ...frame(37, true), blend: 0 });
  for (const key of ["root", "basket", "tamp", "pitcher", "cup", "left", "right"] as const)
    expect(end[key]).toEqual(at(0)[key]);
});

test("Crema's articulated body stands on the floor at adult height", () => {
  const heights = (name: string) => {
    const part = parts(16).find(p => p.id === "crema/" + name)!;
    const pitch = part.rig![0];
    return part.mesh.faces.flatMap(f => f.points.map(([x, y]) =>
      (part.at[1]! + part.scale * (x! * Math.sin(pitch) + y! * Math.cos(pitch))) / MODEL_PER_METRE));
  };
  expect(Math.min(...heights("boot"))).toBeCloseTo(0, 4);
  expect(Math.max(...heights("head"))).toBeCloseTo(1.65, 1);
});
