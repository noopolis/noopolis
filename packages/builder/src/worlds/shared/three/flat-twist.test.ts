import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { handData } from "./flat-hand-data.ts";
import { armTwist, forearms } from "./flat-twist.ts";

describe("distributed forearm rotation", () => {
  for (const tall of [false, true]) it(`keeps the wrist while unwinding the elbow, tall=${tall}`, () => {
    const bind = tall ? forearms.tall : forearms.small;
    const pose = new Int16Array(67 * 8), twist = armTwist(tall);
    const upper = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 1.1);
    for (const side of [1, -1]) {
      const start = (side === 1 ? 7 : 31) * 8;
      const [x, y, z] = handData(tall).wrist;
      const axis = new Vector3(-x, y, z).sub(new Vector3(...bind.elbow)).normalize();
      axis.x *= side;
      const swing = new Quaternion().setFromAxisAngle(new Vector3(0, -axis.z, axis.y).normalize(), 1.5);
      const lower = upper.clone().multiply(swing).multiply(new Quaternion().setFromAxisAngle(axis, side * 80 * Math.PI / 180));
      pose.set(upper.toArray().map(x => Math.round(x * 32767)), start);
      pose.set(lower.toArray().map(x => Math.round(x * -32767)), start + 8);
    }
    const before = pose.slice();
    twist.update(pose);
    expect(pose).toEqual(before);
    const [left, right] = twist.uniforms.armHalfTurn.value;
    expect(left).toBeCloseTo(40 * Math.PI / 180, 4);
    expect(right).toBeCloseTo(-40 * Math.PI / 180, 4);
  });
});
