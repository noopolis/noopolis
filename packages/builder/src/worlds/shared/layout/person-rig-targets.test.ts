import assert from "node:assert/strict";
import { test } from "vitest";
import { bone, poseFloats, restSkeleton, type SkeletonMeasures } from "./body-skeleton.ts";
import { partFrame, restLegLength, rigTargets, type PartFrame } from "./person-rig-targets.ts";

const measures: SkeletonMeasures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const near = (a: readonly number[], b: readonly number[], within = 1e-6): boolean => a.every((v, i) => Math.abs(v - b[i]!) < within);
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const orthonormal = (f: PartFrame): boolean => [f.right, f.up, f.forward].every((v) => Math.abs(dot(v, v) - 1) < 1e-9)
  && Math.abs(dot(f.right, f.up)) < 1e-9 && Math.abs(dot(f.up, f.forward)) < 1e-9 && Math.abs(dot(f.forward, f.right)) < 1e-9;
// Every bone turned a quarter about +Y (ahead +X to -Z) and lifted .1.
const turnedPose = (): Float32Array => {
  const pose = new Float32Array(poseFloats);
  for (let b = 0; b < poseFloats / 12; b++) pose.set([0, 0, 1, 0, 0, 1, 0, .1, -1, 0, 0, 0], b * 12);
  return pose;
};

test("a frame is square and right-handed, forward = up x right, whatever right it is given", () => {
  const frame = partFrame([0, 2, 0], [0, .3, 1]);
  assert.ok(orthonormal(frame));
  assert.ok(near(frame.up, [0, 1, 0]) && near(frame.right, [0, 0, 1]) && near(frame.forward, [1, 0, 0]));
  assert.ok(orthonormal(partFrame([0, 1, 0], [0, 1, 0])), "a right along up still makes a frame");
});

test("at rest the targets are the rest joints, the torso upright facing ahead", () => {
  const rest = restSkeleton("standing", measures), targets = rigTargets(rest);
  assert.equal(targets.kind, "standing");
  assert.deepEqual(targets.pelvis, rest.joints[bone.pelvis]);
  assert.deepEqual(targets.legs[0].end, rest.joints[bone.foot[0]!]);
  assert.deepEqual(targets.arms[1].root, rest.joints[bone.upperArm[1]!]);
  for (const frame of [targets.pelvisFrame, targets.chestFrame, targets.headFrame]) {
    assert.ok(orthonormal(frame));
    assert.ok(near(frame.up, [0, 1, 0], .05) && near(frame.forward, [1, 0, 0], .05), JSON.stringify(frame));
  }
  assert.ok(targets.legs[0].end[2] < 0 && targets.legs[1].end[2] > 0, "its left (-Z) first");
  assert.ok(Math.abs(restLegLength(rest) - .385) < 1e-9);
});

test("the bone matrices move the joints and turn the frames with them", () => {
  const rest = restSkeleton("seated", measures), targets = rigTargets(rest, turnedPose()), pelvis = rest.joints[bone.pelvis]!;
  assert.equal(targets.kind, "seated");
  assert.ok(near(targets.pelvis, [pelvis[2]!, pelvis[1]! + .1, -pelvis[0]!]));
  assert.ok(near(targets.pelvisFrame.forward, [0, 0, -1], .05), JSON.stringify(targets.pelvisFrame));
  const knee = rest.joints[bone.shin[0]!]!;
  assert.ok(near(targets.legs[0].middle, [knee[2]!, knee[1]! + .1, -knee[0]!]));
});
