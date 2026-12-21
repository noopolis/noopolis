import assert from "node:assert/strict";
import { Bone, Group, type Object3D } from "three";
import { test } from "vitest";
import { loadCharacterFile } from "#person-characters";
import {
  act, restLegLength, rigTargets, sofaMeasures,
  type MeshSkin, type RestPlace,
} from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { restPlaceOf, restingPose } from "./body-rest-acting.ts";
import { glbJson } from "./person-glb.ts";
import { personRig, poseRig, type PersonRig } from "./person-glb-rig.ts";

interface Node { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }

async function skeleton(id: string): Promise<PersonRig> {
  const bytes = await loadCharacterFile(id);
  assert.ok(bytes);
  const doc = glbJson(bytes) as { nodes: Node[]; skins: { joints: number[] }[]; scenes: { nodes: number[] }[] };
  const joints = new Set(doc.skins[0]!.joints);
  const make = (index: number): Object3D => {
    const node = doc.nodes[index]!, object = joints.has(index) ? new Bone() : new Group();
    object.name = node.name ?? "";
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
    for (const child of node.children ?? []) object.add(make(child));
    return object;
  };
  const scene = new Group();
  for (const index of doc.scenes[0]!.nodes) scene.add(make(index));
  return personRig(scene);
}

const skinOf = (id: string, pose: "standing" | "seated", child = false): MeshSkin => {
  const look = lookModel("person", id, pose, child), skin = look?.close[0]?.skin ?? look?.near[0]?.skin;
  assert.ok(skin, id + " " + pose);
  return skin;
};

test("Lucia, Valeria, Mara and Alma clear the measured sofa cushion front edge without leg penetration", async () => {
  // Exact measured Almagro sofa rest tags (after projectHomePlace at floor.sy = 0.5874).
  const cases = [
    ["lucia", "almagro/lucia", { kind: "sofa" as const, armrest: 1 as const, back: .141, backTop: .288, front: .135, arm: .248, armTop: .076 }, .5874, false],
    ["vale", "almagro/vale", { kind: "sofa" as const, armrest: 1 as const, back: .141, backTop: .288, front: .135, arm: .344, armTop: .076 }, .5874, false],
    ["mara", "almagro/mara", { kind: "sofa" as const, armrest: 1 as const, back: .141, backTop: .288, front: .135, arm: .248, armTop: .076, act: "scroll" as const }, .5874, false],
    ["alma", "almagro/child", { kind: "sofa" as const, armrest: -1 as const, ...sofaMeasures }, 1, true],
  ] as const;

  for (const [id, charId, rest, spotScale, child] of cases) {
    const look = lookModel("person", id, "seated", child)!;
    const seated = skinOf(id, "seated", child);
    const standing = skinOf(id, "standing", child);
    const place = restPlaceOf("seated", rest, spotScale * look.scale)!;
    const rig = await skeleton(charId);
    const charScale = restLegLength(standing.rest) / rig.legLength;
    const front = place.front!, seat = seated.rest.seat, legR = seated.measures.legR;

    for (const t of [0, 20, 45, 80, 120, 180, 240]) {
      const posed = restingPose(seated, id, place, t, undefined, () => false, false)!;
      const places = poseRig(rig, rigTargets(seated.rest, posed.pose), 1 / charScale);
      const toLook = (name: string) => {
        const p = places.get(name)!;
        return [p.z * charScale, p.y * charScale, -p.x * charScale] as const;
      };
      for (const side of ["L", "R"] as const) {
        const knee = toLook("shin." + side), foot = toLook("foot." + side);
        if (foot[1] < seat - .05) {
          assert.ok(
            knee[0] >= front + legR - .005,
            `${id} t=${t} ${side} knee (${knee[0].toFixed(3)}) penetrates sofa front (${(front + legR).toFixed(3)})`,
          );
          assert.ok(
            foot[0] >= front + legR - .005,
            `${id} t=${t} ${side} foot (${foot[0].toFixed(3)}) penetrates sofa front (${(front + legR).toFixed(3)})`,
          );
        }
      }
    }
  }
});

test("sofa pose selection protects adjacent occupants and offers tucked/lying poses only when space allows", () => {
  const seated = skinOf("vale", "seated");
  const occupied: RestPlace = { kind: "sofa", armrest: 1, back: .2, backTop: .4, front: .19, arm: .46, armTop: .11, mate: { side: -1, gap: .6 } };
  const wideAlone: RestPlace = { kind: "sofa", armrest: 1, back: .2, backTop: .4, front: .19, arm: .46, armTop: .11 };

  const occupiedKeys = new Set<string>();
  const aloneKeys = new Set<string>();
  for (let t = 0; t < 2000; t += 17) {
    occupiedKeys.add(act({ id: "vale", t, rest: seated.rest, measures: seated.measures, place: occupied, mateId: "martin" }).key.split("/")[0]!);
    aloneKeys.add(act({ id: "vale", t, rest: seated.rest, measures: seated.measures, place: wideAlone }).key.split("/")[0]!);
  }
  assert.ok(!occupiedKeys.has("lie") && !occupiedKeys.has("tuck") && !occupiedKeys.has("curl"), "occupied sofa never lies or tucks across mate");
  assert.ok(aloneKeys.has("tuck") || aloneKeys.has("lie"), "unoccupied wide sofa offers relaxed tucked or lying pose");
});
