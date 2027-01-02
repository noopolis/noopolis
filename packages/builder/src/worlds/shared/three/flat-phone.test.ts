import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { Matrix4, Mesh, Quaternion, RawShaderMaterial, Vector3 } from "three";
import { restLegLength, restSkeleton, STANDING_PHONE_REACH } from "../layout/index.ts";
import type { PhoneHold } from "./flat-fingers.ts";
import { phoneFrame } from "./flat-phone.ts";
import { handAction, makeProp, placeProp, propMatrix } from "./flat-props.ts";
import { clothesOf, gripMesh } from "./flat-grip-test-support.ts";
import { poseResident, type ResidentDraw } from "./flat-rig.ts";
import { armTurns, jointsOf, skinned, Surface, type Sitter } from "./flat-sit-test-support.ts";
import type { TrafficItem } from "./scene-input.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };

const joints = [38, 42, 46, 50, 53, 35];

test("the phone fits an 11 mm case including the camera and screen", () => {
  const material = new RawShaderMaterial(), mesh = makeProp("phone").mesh(material);
  try {
    mesh.geometry.computeBoundingBox();
    const size = mesh.geometry.boundingBox!.getSize(new Vector3());
    assert.ok(size.y <= .011 && size.y >= .009, String(size.y));
  } finally {
    mesh.geometry.dispose();
    material.dispose();
  }
});

test("the activity selects the grip, independent of the seat", () => {
  for (const kind of ["stand", "sofa"] as const) {
    for (const action of ["read on the phone", "scroll on the phone", "scroll", "meme"])
      assert.deepEqual(handAction(action, kind), { prop: "phone", hold: "reading" });
    assert.deepEqual(handAction("write messages on the phone", kind), { prop: "phone", hold: "texting" });
    assert.deepEqual(handAction("call", kind), { prop: "phone", hold: "calling" });
    assert.equal(handAction("call back", kind), undefined);
  }
});

describe.each([true, false])("phone, tall=%s", tall => {
  function pose(seated: boolean, action: PhoneHold, time: number, shared = 0, inner: 1 | -1 = tall ? -1 : 1) {
    const call = action === "calling";
    const rest = restSkeleton(seated ? "seated" : "standing", measures), metre = .4167 / (tall ? .7004 : .7128);
    const lounge = { front: .324, inner, shared }, floor = seated ? -.012 : 0;
    const frame = phoneFrame(tall, time, action, seated ? .42 : undefined, lounge);
    const draw: ResidentDraw = { id: "reader", character: "", measures, rest, legs: restLegLength(rest), metre, time,
      ...(seated && { surfaces: { seat: .305, floor, front: .192 }, lounge }),
      fittedHands: true, blink: false, talk: 0, prop: "phone", held: [true, true], frame,
      ...(call && { heed: { toward: new Vector3(1, 0, 0), amount: 1 } }) };
    const data = new Int16Array(67 * 8), size = poseResident(data, draw, tall), scale = size / metre;
    const who: Sitter = { id: draw.id, tall, scale, data, draw, left: 0, point: (bone, p) =>
      p.applyQuaternion(new Quaternion().fromArray(data, bone * 8).normalize())
        .addScaledVector(new Vector3().fromArray(data, bone * 8 + 4), 4 / 32767).multiplyScalar(scale) };
    return { data, who, frame, size, floor, metre };
  }

  test.each([false, true])("the free hand rests on the clothed thigh while reading, phone mesh=%s", async phone => {
    const body = await clothesOf(tall, phone);
    for (const shared of [0, .5, 1]) {
      const { who } = pose(true, "reading", 5.3, shared, 1);
      const { places, bones } = skinned(body, who);
      const thigh = new Surface(places, body.index, k => bones[k]! > 58);
      const near = new Map<number, number>();
      bones.forEach((bone, i) => {
        if (bone < 10 || bone > 29) return;
        const d = thigh.gap(places[3 * i]!, places[3 * i + 1]!, places[3 * i + 2]!);
        near.set(bone, Math.min(near.get(bone) ?? Infinity, d));
      });
      const tips = [14, 18, 22, 26].map(bone => near.get(bone)!);
      const label = JSON.stringify([...near]);
      assert.ok(tips.filter(d => d < .005).length >= 2, label);
      assert.ok(Math.min(...near.values()) > -.003, label);
      assert.ok(near.get(11)! < .012 && tips.filter(d => d < .016).length >= 3, label);
    }
  });

  test("moving the torso and shoulders preserves the grip in both hands", () => {
    const { data, who } = pose(false, "texting", .65);
    const turn = (index: number) => new Quaternion().fromArray(data, index * 8).normalize();
    const previous = [10, 34].map(i => turn(i));
    const wrists = [jointsOf(who, 1).wrist, jointsOf(who, -1).wrist];
    const axis = new Vector3(0, 1, 0), pelvis = new Quaternion().setFromAxisAngle(axis, -.04);
    const chest = new Quaternion().setFromAxisAngle(axis, .08);
    const shoulders = [new Quaternion().setFromAxisAngle(axis, -.11), new Quaternion().setFromAxisAngle(axis, .13)] as const;
    const hips = new Vector3(.012, tall ? .91 : .84, .008);
    const sample = { hips, pelvis, chest, shoulders };
    poseResident(data, { ...who.draw, sample }, tall);
    assert.ok(turn(0).angleTo(pelvis) < .001 && turn(2).angleTo(chest) < .001);
    const centre = who.point(0, new Vector3(0, tall ? .92 : .85, tall ? -.033 : -.008)).divideScalar(who.scale);
    assert.ok(centre.distanceTo(hips) < .001);
    for (const i of [0, 1] as const) {
      assert.ok(turn(i ? 30 : 6).angleTo(chest.clone().multiply(shoulders[i])) < .001);
      assert.ok(turn(i ? 34 : 10).angleTo(previous[i]!) < .001);
      assert.ok(jointsOf(who, i ? -1 : 1).wrist.distanceTo(wrists[i]!) < .001);
    }
  });

  test.each([false, true])("case, fingers and elbows stay inside the standing reach, phone mesh=%s", async phone => {
    const skin = await gripMesh(tall, phone);
    for (const hold of ["calling", "reading", "texting"] as const) for (const time of [0, Math.PI / 4.8, 3 * Math.PI / 4.8]) {
      const { who, frame } = pose(false, hold, time), matrix = propMatrix(frame);
      const { places } = skinned(skin(who.data), who);
      let reach = 0;
      for (let i = 2; i < places.length; i += 3) reach = Math.max(reach, places[i]!);
      for (const x of [-.038, .038]) for (const y of [-.008, .008]) for (const z of [-.075, .075])
        reach = Math.max(reach, new Vector3(x, y, z).applyMatrix4(matrix).z);
      assert.ok(reach <= STANDING_PHONE_REACH, hold + " reaches " + reach);
    }
  });

  test("seated readers can see the screen within the downward range of the eyes", () => {
    for (const action of ["reading", "texting"] as const) for (const inner of [-1, 1] as const) {
      const { who, frame, data, floor, metre } = pose(true, action, .65, 0, inner);
      const eye = who.point(54, tall ? new Vector3(0, 1.663, .11) : new Vector3(0, 1.574, .10));
      const head = new Quaternion().fromArray(data, 54 * 8).normalize();
      const to = new Vector3(-frame.x, frame.y + floor / metre, frame.z).sub(eye).applyQuaternion(head.invert());
      const down = Math.atan2(-to.y, Math.hypot(to.x, to.z)) * 180 / Math.PI;
      assert.ok(down >= 0 && down < 24 && Math.abs(Math.atan2(to.x, to.z)) < .35, JSON.stringify({ action, inner, down, to }));
    }
  });

  test("standing readers keep the phone in sight with their elbow down and clear of their chest", () => {
    for (const time of [0, .65, 1.95]) {
      const { data, who, frame } = pose(false, "reading", time);
      const { shoulder, elbow, wrist } = jointsOf(who, -1), turn = armTurns(who, -1);
      const centre = new Vector3(-frame.x, frame.y, frame.z);
      const eye = who.point(54, tall ? new Vector3(0, 1.663, .11) : new Vector3(0, 1.574, .10));
      const sight = new Vector3(0, 0, 1).applyQuaternion(new Quaternion().fromArray(data, 54 * 8).normalize());
      const angle = sight.angleTo(centre.clone().sub(eye)) * 180 / Math.PI;
      const label = JSON.stringify({ time, shoulder, elbow, wrist, turn, eye, angle });
      assert.ok(angle < 30 && centre.distanceTo(eye) > .3 && centre.distanceTo(eye) < .58, label);
      assert.ok(elbow.y < shoulder.y - .1 && elbow.x < -.17 && elbow.z > -.14, label);
      assert.ok(turn.bent < 45 && turn.wrist < 35 && turn.elbow < 145 && turn.shoulder < 40, label);
      assert.ok(wrist.distanceTo(centre) < .15, label);
    }
  });

  test.each([false, true])("the speaker stays at the ear, head upright and elbow down, seated=%s", seated => {
    const { data, who, frame, floor, metre } = pose(seated, "calling", 0);
    const { shoulder, elbow, wrist } = jointsOf(who, -1), turn = armTurns(who, -1);
    const ear = who.point(54, tall ? new Vector3(-.093, 1.618, .021) : new Vector3(-.088, 1.529, .009));
    const speaker = new Vector3(0, .008, .070).applyMatrix4(propMatrix(frame));
    speaker.x *= -1; speaker.y += floor / metre;
    const label = JSON.stringify({ shoulder, elbow, wrist, turn, ear, speaker });
    assert.ok(ear.distanceTo(speaker) < .006, label);
    assert.ok(new Quaternion().fromArray(data, 54 * 8).normalize().angleTo(new Quaternion()) < .15, label);
    assert.ok(elbow.y < shoulder.y - .1 && elbow.x < -.17 && elbow.z > shoulder.z, label);
    assert.ok(turn.bent < 50 && turn.wrist < 35 && turn.elbow < 150 && turn.shoulder < 55, label);
  });

  test.each([false, true])("the fingers and thumb support the case on both sides, phone mesh=%s", async phone => {
    const skin = await gripMesh(tall, phone);
    for (const [seated, action, shared, inner] of [[false, "calling", 0], [true, "calling", 0, 1], [true, "calling", 0, -1], [false, "reading", 0],
      [true, "reading", 0, 1], [true, "reading", .5], [true, "reading", 1, -1],
      [false, "texting", 0], [true, "texting", 0, 1], [true, "texting", 0, -1]] as const) {
      const { data, frame, size, metre, floor, who } = pose(seated, action, shared * 2, shared, inner);
      const thing = new Mesh();
      placeProp(thing, { at: [0, 0, 0], turn: [0, 1] } as unknown as TrafficItem,
        metre / size, floor / size, frame);
      const back = new Matrix4().copy(thing.matrixWorld).invert(), q = new Quaternion(), t = new Vector3();
      const { places, bones } = skinned(skin(data), { point: (bone, p) => p.applyQuaternion(q.fromArray(data, bone * 8).normalize())
        .addScaledVector(t.fromArray(data, bone * 8 + 4), 4 / 32767).applyMatrix4(back) });
      for (const side of action === "texting" ? [1, -1] as const : [-1] as const) {
        const gap = joints.map(() => Infinity), nearest = joints.map(() => new Vector3());
        let depth = Infinity, clearance = Infinity;
        for (let i = 0; i < bones.length; i++) {
          const joint = bones[i]! + (side === 1 ? 24 : 0);
          if (joint < 34 || joint > 53) continue;
          const p = t.fromArray(places, i * 3);
          clearance = Math.min(clearance, -side * p.x);
          // Signed distance to the body of the case, including edges and corners.
          const x = Math.abs(p.x) - .038, y = Math.abs(p.y) - .005, z = Math.abs(p.z) - .075;
          const d = Math.min(0, Math.max(x, y, z)) + Math.hypot(Math.max(0, x), Math.max(0, y), Math.max(0, z));
          depth = Math.min(depth, d);
          const j = joints.indexOf(joint);
          if (j === -1 || d >= gap[j]!) continue;
          gap[j] = d;
          nearest[j]!.copy(p);
        }
        const turn = armTurns(who, side);
        const label = JSON.stringify({ seated, action, side, turn, inner, shared, gap, depth, clearance, nearest });
        assert.ok(depth > -.002 && gap.every(d => d < (action === "calling" ? .005 : .004)), label);
        if (action === "texting") {
          assert.ok(clearance > .002, label);
          assert.ok(nearest.slice(0, 4).every(p => p.y < -.004) && nearest[4]!.y > .006, label);
          assert.ok(turn.bent < 45 && turn.wrist < 35 && turn.elbow < 140 && turn.shoulder < 55, label);
          continue;
        }
        if (action === "calling") {
          assert.ok(nearest.slice(0, 4).every(p => p.x < -.03) && nearest[4]!.x > .03, label);
          continue;
        }
        assert.ok(nearest.slice(0, 3).every(p => p.x < -.008 && p.y < -.004) && nearest[5]!.y < -.004, label);
        assert.ok(nearest[3]!.z < -.074, label);
        assert.ok(nearest[0]!.z > .012 && nearest[1]!.z > -.016, label);
        assert.ok(nearest[4]!.x <= .0335 && nearest[4]!.y < .008, label);
        assert.ok(nearest[4]!.y > .004 && nearest[4]!.x > 0, label);
      }
    }
  });
});
