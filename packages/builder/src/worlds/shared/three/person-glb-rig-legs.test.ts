import { describe, expect, it } from "vitest";
import { Matrix4, Quaternion, SkinnedMesh, Vector3 } from "three";
import { customLook } from "@noopolis/model";
import { posedWearer, standingSkin, untexturedBase } from "./custom-layer-fit-test-support.ts";

// A nearly straight knee leaves the bend plane to rounding, and a thigh that rolls half a turn on it pulls every
// vertex the hip and thigh share inward (the custom man's shirt then shows through his jacket at the hip).
const poses: [string, number, number][] = [["stand", 0, 1], ["walkA", .35, .2], ["walkB", -.55, .3], ["walkC", .85, .1],
  ["walkD", -.9, .15], ["walkE", .6, .45], ["startA", .2, .8], ["startB", -.3, .6], ["startC", .1, .95]];

/** How far a thigh's skinning turns about the up axis, in degrees. A half turn is the fault; the rear leg at full stride
 * still rolls up to about 80. */
function thighRoll(mesh: SkinnedMesh, side: "L" | "R"): number {
  const i = mesh.skeleton.bones.findIndex((b) => b.name.replace(".", "") === "thigh" + side);
  const q = new Quaternion();
  new Matrix4().multiplyMatrices(mesh.skeleton.bones[i]!.matrixWorld, mesh.skeleton.boneInverses[i]!).decompose(new Vector3(), q, new Vector3());
  const twist = new Quaternion(0, q.y, 0, q.w).normalize();
  return 2 * Math.acos(Math.min(1, Math.abs(twist.w))) * 180 / Math.PI;
}

describe("leg roll on the posed rig", async () => {
  const skin = await standingSkin("stage-man");
  for (const id of ["custom/man", "custom/woman"] as const) it(`keeps ${id}'s thighs from rolling while standing and walking`, async () => {
    const base = await untexturedBase(id), look = customLook({ id: "p", age: 36, character: id, appearance: {} })!;
    const rolls = poses.flatMap(([name, step, passing]) => {
      const top = posedWearer(base, look, { skin, step, passing }).getObjectByName("Exposed") as SkinnedMesh;
      return (["L", "R"] as const).map((side) => [`${name} ${side}`, Math.round(thighRoll(top, side))] as const);
    });
    expect(rolls.filter(([, roll]) => roll > 90)).toEqual([]);
  });
});
