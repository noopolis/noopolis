import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { handData } from "./flat-hand-data.ts";
import { armTwist, forearms } from "./flat-twist.ts";

describe("distributed forearm rotation", () => {
  it("raises the hem only when both thighs fold relative to the pelvis", () => {
    const pose = new Int16Array(67 * 8), twist = armTwist(true);
    function rotate(joint: number, degrees: number) {
      const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), degrees * Math.PI / 180);
      pose.set(q.toArray().map(x => Math.round(x * 32767)), joint * 8);
      twist.update(pose);
      return twist.uniforms.seated.value;
    }
    rotate(0, 30);
    rotate(59, 30);
    expect(rotate(62, 30)).toBe(0);
    expect(rotate(59, -60)).toBe(0);
    expect(rotate(62, 1)).toBe(0);
    expect(rotate(62, 0)).toBeCloseTo(0, 6);
    expect(rotate(62, -30)).toBeCloseTo(.5, 3);
    expect(rotate(62, -60)).toBeCloseTo(1, 6);
  });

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
