import assert from "node:assert/strict";
import { test } from "vitest";
import { Quaternion, Vector3 } from "three";
import { restLegLength, restSkeleton, type PlacedFixture, type Triple } from "../layout/index.ts";
import { atCounter, cooking, washing, worktop } from "./flat-hands.ts";
import { Attention, between, breathAt, heavyLids, workSight } from "./flat-life.ts";
import { poseResident } from "./flat-rig.ts";
import type { TrafficItem } from "./scene-input.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 }, rest = restSkeleton("standing", measures);
const cooker: PlacedFixture = { name: "cooker-60", at: [21, 3, 5], scale: [1, .71, 1], heading: 4.1 }, basin: PlacedFixture = { ...cooker, name: "basin", scale: [.75, .71, .8] };
const apart = (a: Triple, b: Triple): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test("the eyes of somebody who cooks lie on the knife, then on the pan, and at the basin on the hand at the tap", () => {
  const tool = (t: number, name: string): Triple => worktop(cooker).point(cooking(t).tools.find(p => p.name === name)!.at);
  assert.ok(apart(workSight(cooker, cooking(1)), tool(1, "knife")) < .01);
  assert.ok(apart(workSight(cooker, cooking(12)), tool(12, "pan")) < .01);
  const wash = washing(3, false);
  assert.ok(apart(workSight(basin, wash), worktop(basin).point(wash.right)) < .01);
});

test("the chest rises and sinks about sixteen times a minute and the hands stay at their work", () => {
  const rises = Array.from({ length: 600 }, (_, i) => breathAt(i / 10, "someone"));
  assert.ok(Math.min(...rises) >= 0 && Math.max(...rises) <= 1 && Math.max(...rises) > .95 && Math.min(...rises) < .05);
  const breaths = rises.filter((v, i) => i && rises[i - 1]! < .5 && v >= .5).length;
  assert.ok(breaths > 11 && breaths < 20, breaths + " breaths a minute");
  const item = atCounter({ scale: 1, character: { measures, rest, legs: restLegLength(rest) } } as TrafficItem, cooker, cooking(1));
  const point = (air: number, bone: number, at: Triple): Vector3 => {
    const data = new Int16Array(67 * 8);
    poseResident(data, { ...item.character!, time: 1, air }, true);
    return new Vector3(...at).applyQuaternion(new Quaternion().fromArray(data, bone * 8).normalize()).add(new Vector3().fromArray(data, bone * 8 + 4).multiplyScalar(4 / 32767));
  };
  assert.ok(point(1, 31, [-.187, 1.38, -.008]).y - point(0, 31, [-.187, 1.38, -.008]).y > .003, "shoulders");
  const wrist = point(1, 34, [-.483, 1.065, .177]).distanceTo(point(0, 34, [-.483, 1.065, .177]));
  assert.ok(wrist < .002, "the wrist moves " + wrist);
});

test("lids open slowly, with slow blinks on the way, and are free before the feet are on the floor", () => {
  assert.equal(heavyLids(0), 1);
  assert.equal(heavyLids(.04), 1);
  assert.ok(heavyLids(.18) > .4 && heavyLids(.18) < .6);
  assert.ok(heavyLids(.36) > .9 && heavyLids(.53) > .9, "two slow blinks");
  assert.equal(heavyLids(.85), 0);
  for (let i = 0; i < 1000; i++) assert.ok(Math.abs(heavyLids((i + 1) / 1000) - heavyLids(i / 1000)) < .04, "no jump at " + i / 1000);
});

test("the head turns to the other one while one speaks, hands at work get looks in between, and turns back", () => {
  const calm = new Attention(), busy = new Attention(), seen: number[] = [];
  let most = 0;
  for (let i = 0; i <= 200; i++) { most = calm.at("a", i / 20, i < 160, false); seen.push(busy.at("a", i / 20, i < 160, true)); if (i === 100) assert.equal(most, 1); }
  assert.equal(most, 0);
  assert.ok(Math.max(...seen) === 1 && seen.slice(40, 150).some(v => v === 0));
  // Two who face each other two metres apart: straight ahead for both.
  const data = new Int16Array(67 * 8);
  data[54 * 8 + 3] = 32767;
  const one = { data, at: [0, 0, 0], ahead: 1, across: 0, size: 1 }, other = { ...one, at: [2, .1, 0], ahead: -1 };
  for (const [d, up] of [[between(one, other), .1], [between(other, one), -.1]] as const) assert.ok(d.z > 1.8 && Math.abs(d.x) < 1e-6 && Math.abs(d.y - up) < 1e-6);
});
