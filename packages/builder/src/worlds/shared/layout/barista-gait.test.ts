import assert from "node:assert/strict";
import { test } from "vitest";
import { baristaPoint, baristaPoses, baristaTasks } from "./barista-gait.ts";

const moved = (p: [number, number, number], s: number, task: number): number => {
  const q = baristaPoint(p, s, task);
  return Math.hypot(q[0]! - p[0], q[1]! - p[1], q[2]! - p[2]);
};

test("a counter barista moves only its arms and head: its column and torso stay put at every task", () => {
  assert.equal(baristaPoses.length, Object.keys(baristaTasks).length);
  for (const task of Object.values(baristaTasks)) for (const s of [-1, 0, 1]) {
    for (const p of [[0, 0, 0], [.15, .3, .15], [0, .6, .1], [.16, .62, 0]] as [number, number, number][])
      assert.equal(moved(p, s, task), 0, `the body holds still (${p}, task ${task})`);
  }
});

test("each task works the arms differently, and a forearm stays on its upper arm at the elbow", () => {
  const grip: [number, number, number] = [.42, .755, .24], elbowIn: [number, number, number] = [.17, .77, .24], elbowOut: [number, number, number] = [.19, .77, .24];
  const tips = Object.values(baristaTasks).map((task) => baristaPoint(grip, 1, task).map((n) => n!.toFixed(2)).join());
  assert.equal(new Set(tips).size, tips.length, "every task holds the right gripper somewhere else");
  assert.ok(moved(grip, 1, baristaTasks.steam) - moved(grip, -1, baristaTasks.steam) !== 0, "a stroke moves it back and forth");
  for (const task of Object.values(baristaTasks)) for (const s of [-1, 1]) {
    const a = baristaPoint(elbowIn, s, task), b = baristaPoint(elbowOut, s, task);
    assert.ok(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < .05, `the elbow holds together (task ${task})`);
  }
});
