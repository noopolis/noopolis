import assert from "node:assert/strict";
import { Mesh, Quaternion, Vector3 } from "three";
import { describe, test } from "vitest";
import { restLegLength, restSkeleton } from "../layout/index.ts";
import { gripMesh } from "./flat-grip-test-support.ts";
import { placeProp, propFrame } from "./flat-props.ts";
import { poseResident } from "./flat-rig.ts";
import { skinned } from "./flat-sit-test-support.ts";
import type { TrafficItem } from "./scene-input.ts";

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
const rest = restSkeleton("seated", measures);
const floor = -.012;

describe.each([false, true])("controller, tall=%s", tall => {
  const metre = .4167 / (tall ? .7004 : .7128);
  const lounge = { front: .324, inner: tall ? -1 as const : 1 as const, shared: 0 };
  test.each([false, true])("thumb, index and palm stay on the controls, small=%s", async small => {
    const skin = await gripMesh(tall, small);
    const data = new Int16Array(67 * 8), thing = new Mesh();
    for (let tick = 0; tick <= 96; tick++) {
      const time = tick / 24;
      const frame = propFrame("controller", time, .42, lounge);
      const size = poseResident(data, {
        id: "player", character: "", measures, rest, legs: restLegLength(rest), metre, time,
        surfaces: { seat: .305, floor, front: .192 }, lounge, fittedHands: true, blink: false,
        talk: 0, prop: "controller", held: [true, true], frame,
      }, tall);
      placeProp(thing, { at: [0, 0, 0], turn: [0, 1] } as unknown as TrafficItem, metre / size, floor / size, frame);
      const back = thing.matrixWorld.clone().invert(), q = new Quaternion(), p = new Vector3();
      const { places, bones } = skinned(skin(data), { point: (bone, v) => v.applyQuaternion(q.fromArray(data, bone * 8).normalize())
        .addScaledVector(p.fromArray(data, bone * 8 + 4), 4 / 32767).applyMatrix4(back) });
      for (const side of [-1, 1]) {
        const distance = Math.abs(time - (side > 0 ? 1.3 : 3.3));
        const button = distance <= .15;
        const c = Math.cos(.26), s = Math.sin(.26);
        let thumb = Infinity, index = Infinity, palm = Infinity, depth = Infinity;
        for (let i = 0; i < bones.length; i++) {
          const bone = bones[i]! - (side > 0 ? 24 : 0);
          if (bone < 10 || bone > 29) continue;
          p.fromArray(places, 3 * i).multiplyScalar(1000);
          const x = p.x * side, y = p.y, z = p.z;
          const trigger = (Math.hypot((x - 47) / 18, (y + 4) / 12, (z - 42) / 12) - 1) * 12;
          const shell = (Math.hypot((x - 46) / 32, (y - 1) / 18.5, (z - 12) / 34) - 1) * 18.5;
          const handle = (Math.hypot((c * (x - 58) + s * (z + 26)) / 18.5, (y + 8) / 18.5,
            (c * (z + 26) - s * (x - 58)) / 53) - 1) * 18.5;
          const stick = Math.max(Math.hypot(x - 27, z + 12) - 8.8, Math.abs(y - 27.8) - 2.3);
          depth = Math.min(depth, trigger, shell, handle, stick);
          if (bone === 11) palm = Math.min(palm, shell, handle);
          if (bone === 14) index = Math.min(index, trigger);
          if (bone === 29) thumb = Math.min(thumb, button ? Math.hypot(x - 50, y - 21, z - 5.5) : stick);
        }
        const label = JSON.stringify({ tall, small, time, side, thumb, index, palm, depth });
        assert.ok(depth > -3 && index < 2 && palm < 2, label);
        // During the move between the stick and button the thumb lifts clear.
        if (button || distance >= .5) assert.ok(Math.abs(thumb) < 2, label);
      }
    }
  });
});
