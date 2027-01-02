import assert from "node:assert/strict";
import { Quaternion, Vector3 } from "three";
import { test } from "vitest";
import type { Contact } from "./flat-hold-data.ts";
import { followWrist } from "./flat-holds.ts";
import { sampleElbow, solveArm } from "./flat-limbs.ts";
import { poseResident } from "./flat-rig.ts";
import { jointsOf, sitters } from "./flat-sit-test-support.ts";

test("the wrist follows the approach, locks to the rotating object, then lets go", () => {
  const grip: Contact["propFromWrist"] = { position: [.1, 0, 0], rotation: [0, 0, 0, 1] };
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  const position = new Vector3(.1, .95, .18), centre = new Vector3(.12, 1.1, .4);
  const wrist = new Vector3();
  for (const weight of [0, .5, 1, .5, 0]) {
    const pose = followWrist({ position, rotation: new Quaternion(), fingers: [], held: { centre, rotation, grip, weight } }, wrist, -.1);
    assert.ok(wrist.distanceTo(new Vector3(.1, .85, .18).lerp(new Vector3(.12, 1, .3), weight)) < 1e-6);
    assert.ok(Math.abs(pose.turn.angleTo(rotation) - (1 - weight) * Math.PI / 2) < 1e-6);
  }
  assert.deepEqual(position.toArray(), [.1, .95, .18]);
  assert.deepEqual(centre.toArray(), [.12, 1.1, .4]);
});

test("a seated motion carries its waist and head independently and plants both feet", () => {
  const [who] = sitters();
  const head = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -.38);
  const waist = new Vector3(0, .76, -.11);
  const feet = [new Vector3(.14, .072, .272), new Vector3(-.14, .072, .233)] as const;
  const sample = { head, waist, feet, chest: new Quaternion(), pelvis: new Quaternion(), hips: new Vector3(0, .56, -.09),
    shoulders: [new Quaternion(), new Quaternion()] as const };
  for (const z of [-.09, -.12]) {
    sample.hips.z = z;
    poseResident(who.data, { ...who.draw, sample }, false);
    assert.ok(new Quaternion().fromArray(who.data, 54 * 8).normalize().angleTo(head) < .001);
    assert.ok(who.point(2, new Vector3(0, 1.095, -.014)).distanceTo(waist) < .001);
    assert.ok(jointsOf(who, 1).heel.distanceTo(feet[0]) < .001);
    assert.ok(jointsOf(who, -1).heel.distanceTo(feet[1]) < .001);
  }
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

test("only a free hand can change its turn when no elbow position can make the bend", () => {
  for (const locked of [false, true]) {
    const turn = new Quaternion(), wrist = new Vector3(.49, 0, 0), axis = new Vector3(0, .25, 0);
    const elbow = sampleElbow(new Vector3(), wrist, .25, axis.clone(), new Vector3(0, -1, 0), turn, locked);
    if (locked) assert.ok(turn.equals(new Quaternion()));
    else assert.ok(axis.applyQuaternion(turn).angleTo(wrist.sub(elbow)) < Math.PI / 4);
  }
});
