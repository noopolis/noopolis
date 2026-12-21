import { describe, expect, it } from "vitest";
import { Vector3, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { customLook } from "@noopolis/model";
import { bedMotion, restLegLength, rigTargets, sleeperMatrices, type MeshSkin } from "../layout/index.ts";
import { standingSkin, untexturedCharacter } from "./custom-layer-fit-test-support.ts";
import { applyCustomLook } from "./person-custom.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";

// Asleep, a knee bends where the look's does through the night, also when the look's knee is only a little bent (a
// sleeper stretching at about minute 155): no leg is pulled toward a side of its own.
const rigs = [["custom-man.glb", "stage-man"], ["custom-woman.glb", "stage-woman"], ["almagro-mara.glb", "mara"], ["almagro-julian.glb", "julian"]] as const;
const cover = { edge: 0, id: "stage-bed", width: .5, offset: 0, length: 1.2, height: .1 };
// The look's frame to the character's (person-glb-rig.ts).
const character = (v: readonly number[]): Vector3 => new Vector3(-v[2]!, v[1]!, v[0]!);
// Which way a knee stands off its hip to ankle line.
const kneeSide = (hip: Vector3, knee: Vector3, ankle: Vector3): Vector3 => {
  const along = ankle.clone().sub(hip).normalize(), off = knee.clone().sub(hip);
  return off.addScaledVector(along, -off.dot(along));
};

describe("knees asleep", () => {
  for (const [file, id] of rigs) it(`bends ${file}'s sleeping knees toward the look's`, async () => {
    const base = await untexturedCharacter(file), skin = await standingSkin(id) as MeshSkin, body: Object3D = clone(base.scene);
    if (base.info.customization) applyCustomLook(body, base.info.customization, customLook({ id, age: 36, character: file.replace(".glb", "").replace("-", "/"), appearance: { wear: { layers: ["jacket"] } } })!);
    const rig = personRig(body), scale = rig.legLength / restLegLength(skin.rest), off: string[] = [];
    for (const minute of [60, 155, 250, 420]) {
      const targets = rigTargets(skin.rest, sleeperMatrices(skin, bedMotion(cover, id, minute), 1, 0)), places = poseRig(rig, targets, scale);
      targets.legs.forEach((leg, i) => {
        const look = kneeSide(character(leg.root), character(leg.middle), character(leg.end)), s = "LR"[i]!;
        const own = kneeSide(places.get("thigh." + s)!, places.get("shin." + s)!, places.get("foot." + s)!);
        const degrees = own.angleTo(look) * 180 / Math.PI;
        if (degrees > 6) off.push(`minute ${minute} ${s} ${degrees.toFixed(0)} degrees`);
      });
    }
    expect(off).toEqual([]);
  }, 60000);
});
