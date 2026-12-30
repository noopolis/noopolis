import assert from "node:assert/strict";
import { it } from "vitest";
import { isCrashTouch, roomToBend, type GridBody } from "./street-box-overlap.ts";
import type { RoadSpot } from "./street-drive.ts";

// A street that runs along x for 10 m and then turns off at a right angle.
const ahead = (way: number): RoadSpot => way < 10 ? [way, 0, 0, 0] : [10, 0, way - 10, Math.PI / 2];
const cyclist = (x: number, z: number, heading: number): GridBody => ({
  x, z, prevX: x, prevZ: z, cos: Math.cos(heading), sin: Math.sin(heading), prevCos: Math.cos(heading), prevSin: Math.sin(heading),
  long: 1, wide: .5, speed: 4, hidden: false, turn: -2, passable: true, at: 0,
});
const car = { long: 2.2, wide: .9 };

it("a car stops short of a bend while a cyclist comes round it on the car's line", () => {
  assert.equal(roomToBend(ahead, car, [cyclist(10, 8, -Math.PI / 2)], 1, .4), 6);
});

it("a car takes the bend when the cyclist rides its way, keeps aside or is not there", () => {
  assert.equal(roomToBend(ahead, car, [cyclist(10, 8, Math.PI / 2)], 1, .4), Infinity);
  assert.equal(roomToBend(ahead, car, [cyclist(12, 8, -Math.PI / 2)], 1, .4), Infinity);
  assert.equal(roomToBend(ahead, car, [], 1, .4), Infinity);
});

it("a car that is in the bend already leaves it", () => {
  assert.equal(roomToBend((way) => ahead(way + 9), car, [cyclist(10, 8, -Math.PI / 2)], 1, .4), Infinity);
});

it("only the two cars of one crash or a wreck lifted on its flatbed may touch", () => {
  const c1 = { damage: { crashId: 7 }, at: [0, .316, 0] }, c2 = { damage: { crashId: 7 }, at: [1, .316, 0] };
  const otherCrash = { damage: { crashId: 8 }, at: [0, .316, 0] }, departed = { damage: {}, at: [0, .316, 0] };
  const plain = { at: [0, .316, 0] }, flatbed = { tow: { kind: "flatbed" }, at: [0, .316, 0] };
  const lifted = { damage: { crashId: 7 }, at: [0, .316 + .4, 0] };
  assert.equal(isCrashTouch(c1, c2), true);
  assert.equal(isCrashTouch(c1, otherCrash), false);
  assert.equal(isCrashTouch(c1, departed), false);
  assert.equal(isCrashTouch(departed, departed), false);
  assert.equal(isCrashTouch(c1, plain), false);
  assert.equal(isCrashTouch(plain, plain), false);
  assert.equal(isCrashTouch(flatbed, lifted), true);
  assert.equal(isCrashTouch(flatbed, c1), false);
  assert.equal(isCrashTouch(flatbed, plain), false);
});
