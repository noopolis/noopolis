import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { Euler, Quaternion, Vector3 } from "three";
import { restLegLength, restSkeleton, rigTargets } from "../layout/index.ts";
import { solveArm } from "./flat-limbs.ts";
import { poseResident } from "./flat-rig.ts";
import { contactKey, holdProp, holdTool } from "./flat-holds.ts";
import { phoneFrame } from "./flat-phone.ts";

const { applyHand } = vi.hoisted(() => ({ applyHand: vi.fn() }));
vi.mock("./flat-hand.ts", () => ({
  applyHand,
  cuffWrist: (_taller: boolean, sign: number) => new Vector3(.44 * sign, 1.016, .138),
}));

vi.mock("./flat-hand-data.ts", () => ({
  handContact: (_taller: boolean, key: string) => key === "textLeft" || key === "spoon" ? {
    propFromWrist: { position: [.08, .02, -.04], rotation: [0, 0, 0, 1] },
    fingers: Array.from({ length: 15 }, () => [0, 0, 0, 1]), pole: [.2, -.8, -.4],
  } : undefined,
}));

test("the free hand never receives the grip for the opposite side", () => {
  const reading = phoneFrame(false, 0, "reading"), texting = phoneFrame(false, 0, "texting");
  assert.equal(contactKey("phone", reading, true), undefined);
  assert.equal(contactKey("phone", texting, true), "textLeft");
  assert.equal(contactKey("phone", texting, false), "textRight");
  const frame = { x: 0, y: 1, z: .3, tilt: 0, width: 0, lift: 0, reach: 0 };
  assert.equal(contactKey("fork", frame, true), undefined);
  assert.equal(contactKey("controller", frame, false), "controllerRight");
});

test("a fitted hand follows the case and blends the elbow as it lets go", () => {
  const frame = phoneFrame(true, .4, "texting");
  const q = new Quaternion().setFromEuler(new Euler(frame.tilt, 0, 0, "YXZ"));
  const target = new Vector3(.08, .02, -.04).applyQuaternion(q).add(new Vector3(0, frame.y, frame.z).multiplyScalar(.99));
  target.y -= .012;
  for (const weight of [1, .6, .2, 0]) {
    const wrist = new Vector3(), pole = new Vector3();
    const held = holdProp("phone", frame, true, true, .99, -.012, weight, wrist, pole, true);
    assert.ok(wrist.distanceTo(target.clone().multiplyScalar(weight)) < 1e-6);
    assert.ok(pole.distanceTo(new Vector3(.2, -.8, -.4).multiplyScalar(weight)) < 1e-6);
    assert.equal(held?.fitted ?? false, !!weight);
    if (held) assert.equal(held.fingers.length, 15);
  }
  const fallback = holdProp("phone", frame, false, true, 1, 0, 1, new Vector3(), new Vector3(), true);
  assert.equal(fallback?.fitted, false);
});

test("the hand takes the spoon in counter coordinates", () => {
  const wrist = new Vector3(), pole = new Vector3(), centre = new Vector3(.2, .9, .3);
  const held = holdTool({ name: "spoon", turn: new Quaternion(), weight: 1 }, false, centre, wrist, pole, new Vector3(), true);
  assert.ok(held?.fitted);
  assert.ok(wrist.distanceTo(new Vector3(.12, .92, .34)) < 1e-6);
  assert.deepEqual(pole.toArray(), [.2, -.8, -.4]);
});

test("only fitted hands receive new joint values and an unsupported grip stays relaxed", () => {
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 }, rest = restSkeleton("standing", measures);
  const draw = { id: "reader", character: "", measures, rest, legs: restLegLength(rest), metre: .59, time: .4,
    blink: false, talk: 0, prop: "phone" as const, frame: phoneFrame(false, .4, "texting") };
  const data = new Int16Array(67 * 8);
  poseResident(data, draw, false);
  assert.equal(applyHand.mock.calls.length, 0);
  poseResident(data, { ...draw, fittedHands: true }, false);
  const [left, right] = applyHand.mock.calls;
  assert.equal(left![2], 1);
  assert.equal(left![5].length, 15);
  assert.equal(left![6], 1);
  assert.equal(right![2], -1);
  assert.equal(right![5], undefined);
  assert.equal(right![7], "phone");
});

test("empty, occupied and open palms select a pose for each fitted hand", () => {
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 }, rest = restSkeleton("standing", measures);
  const draw = { id: "resident", character: "", measures, rest, legs: restLegLength(rest), metre: .59, time: 0,
    blink: false, talk: 0, fittedHands: true, held: [true, false] as const };
  const data = new Int16Array(67 * 8), targets = rigTargets(rest);
  applyHand.mockClear();
  poseResident(data, { ...draw, targets }, false);
  poseResident(data, { ...draw, targets: { ...targets, palms: [[1, 0, 0], [-1, 0, 0]] } }, false);
  poseResident(data, { ...draw, handPose: "open" }, false);
  assert.deepEqual(applyHand.mock.calls.map(call => call[7]), ["curl", "rest", "palms", "palms", "open", "open"]);
});

test("washing uses the worktop offset before the tool turns and keeps the original fallback", () => {
  const centre = new Vector3(.2, .9, .3), wrist = new Vector3(), pole = new Vector3();
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  const tool = { handKey: "spoon", origin: [.005, .01, -.015] as const, turn, weight: 1 };
  assert.equal(holdTool(tool, false, centre, wrist, pole, new Vector3(), false), undefined);
  assert.equal(wrist.lengthSq(), 0);
  assert.ok(holdTool(tool, false, centre, wrist, pole, new Vector3(), true, .5)?.fitted);
  assert.ok(wrist.distanceTo(new Vector3(.21, 1, .37)) < 1e-6);
  assert.deepEqual(centre.toArray(), [.2, .9, .3]);
});

test("a held wrist can turn the elbow without moving the contact or stretching the arm", () => {
  const shoulder = new Vector3(), wrist = new Vector3(0, 0, .35);
  const axis = new Vector3(0, Math.sqrt(.51), .7);
  for (const sign of [-1, 1]) {
    const pole = new Vector3(sign, 0, 0);
    const elbow = solveArm(shoulder, wrist, .25, .25, pole, axis);
    const forearm = wrist.clone().sub(elbow);
    assert.ok(Math.abs(forearm.angleTo(axis) * 180 / Math.PI - 43) < .001);
    assert.ok(elbow.x * sign > 0);
    assert.ok(Math.abs(shoulder.distanceTo(elbow) - .25) < 1e-8);
    assert.ok(Math.abs(forearm.length() - .25) < 1e-8);
    assert.deepEqual(wrist.toArray(), [0, 0, .35]);
  }
  const aligned = new Vector3(0, -1, 0);
  assert.deepEqual(solveArm(shoulder, wrist, .25, .25, aligned, axis), solveArm(shoulder, wrist, .25, .25, aligned));
});
