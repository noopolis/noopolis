import assert from "node:assert/strict";
import { test } from "vitest";
import { Matrix4, Mesh, Quaternion, Vector3 } from "three";
import { restLegLength, restSkeleton } from "../layout/index.ts";
import { placeProp, propFrame } from "./flat-props.ts";
import { poseResident, type ResidentDraw } from "./flat-rig.ts";
import type { Lounge } from "./flat-sit.ts";
import type { TrafficItem } from "./scene-input.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 }, rest = restSkeleton("seated", measures);
const palmAt = { tall: [.483 + .05, 1.065 - .045, .177 + .032], small: [.438 + .03, 1.013 - .052, .139 + .039] } as const;

/** On a plain cushion, and on either side of the deep sofa. */
const seats: readonly (Lounge | undefined)[] = [undefined, { front: .324, inner: 1, shared: 0 }, { front: .324, inner: -1, shared: 0 }, { front: .324, inner: 1, shared: 1 }];
/** Points of both hands (given for the left hand at rest, each with its bone), in the frame of the thing they hold: x to the right hand, y off its face. */
function held(prop: "phone" | "controller", tall: boolean, time: number, points: readonly (readonly [bone: number, x: number, y: number, z: number])[], lounge: Lounge | undefined): Vector3[][] {
  const data = new Int16Array(67 * 8), metre = .5874 / (tall ? .8352 : .8648), floor = -.012;
  const draw: ResidentDraw = { id: "a", character: "", measures, rest, legs: restLegLength(rest), metre, time, blink: false, talk: 0, surfaces: { seat: .305, floor, front: .192 }, prop, ...(lounge && { lounge }) };
  const size = poseResident(data, draw, tall), thing = new Mesh();
  placeProp(thing, { at: [0, 0, 0], turn: [0, 1] } as unknown as TrafficItem, metre / size, floor / size, propFrame(prop, time, .42, lounge));
  const back = new Matrix4().copy(thing.matrixWorld).invert();
  return [[1, 0], [-1, 24]].map(([side, other]) => points.map(([bone, x, y, z]) => {
    const o = (bone + other!) * 8, q = new Quaternion(data[o]!, data[o + 1]!, data[o + 2]!, data[o + 3]!).normalize();
    return new Vector3(side! * x, y, z).applyQuaternion(q).add(new Vector3(data[o + 4]!, data[o + 5]!, data[o + 6]!).multiplyScalar(4 / 32767)).applyMatrix4(back);
  }));
}
const palms = (prop: "phone" | "controller", tall: boolean, time: number, lounge: Lounge | undefined): Vector3[] => held(prop, tall, time, [[10, ...palmAt[tall ? "tall" : "small"]]], lounge).map(([palm]) => palm!);

test("one hand lies behind the phone and the other stays away from it", () => {
  for (const lounge of seats) for (const tall of [false, true]) for (const time of [0, .65, 1.9]) {
    const [left, right] = palms("phone", tall, time, lounge);
    assert.ok(right!.y < -.012 && right!.y > -.045, `palm ${right!.y} m behind the phone`);
    assert.ok(right!.x > 0 && right!.x < .06, `palm ${right!.x} m from its middle`);
    assert.ok(left!.distanceTo(right!) > .14, "the hands do not run into each other");
  }
});

test("the hands hold a controller from outside, one on each side", () => {
  for (const lounge of seats) for (const tall of [false, true]) for (const time of [0, .65, 1.9]) {
    const [left, right] = palms("controller", tall, time, lounge);
    for (const [palm, side] of [[left!, -1], [right!, 1]] as const) assert.ok(palm.x * side > .06 && palm.x * side < .11, `palm ${palm.x} m from the middle`);
  }
});

test("his thumbs lie on the two sticks, the first fingers in front and the others under the controller", () => {
  const wrist = [.483, 1.065, .177] as const, tip = (bone: number, x: number, y: number, z: number) => [bone, wrist[0] + x / 1000, wrist[1] + y / 1000, wrist[2] + z / 1000] as const;
  for (const lounge of seats) for (const time of [0, .65, 1.9]) for (const [side, hand] of held("controller", true, time, [tip(29, 21, -66, 88), tip(14, 89, -104, 110), tip(22, 101, -128, 75), tip(26, 90, -128, 43)], lounge).entries()) {
    const [thumb, first, third, little] = hand as [Vector3, Vector3, Vector3, Vector3], sign = side ? 1 : -1;
    assert.ok(thumb.distanceTo(new Vector3(sign * .027, .031, -.012)) < .018, `thumb ${thumb.toArray()}`);
    assert.ok(first.z > .035 && Math.abs(first.y) < .025, `first finger ${first.toArray()}`);
    for (const under of [third, little]) assert.ok(under.y < -.012 && under.x * sign > 0 && under.x * sign < .085, `finger under it ${under.toArray()}`);
  }
});
