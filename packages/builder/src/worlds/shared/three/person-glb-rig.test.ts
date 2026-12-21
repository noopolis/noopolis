import assert from "node:assert/strict";
import { Bone, Group, type Object3D } from "three";
import { test } from "vitest";
import { loadCharacterFile } from "#person-characters";
import { act, bedMotion, poseFloats, restLegLength, rigTargets, skinMatrices, sleeperMatrices, sofaMeasures, type MeshSkin, type RestPlace } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { glbJson } from "./person-glb.ts";
import { personRig, poseRig, type PersonRig } from "./person-glb-rig.ts";
import { peopleMotion } from "./people-motion.ts";

interface Node { name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }

// The character's skeleton straight from its glTF nodes (no meshes or pictures, so plain Node builds it).
async function skeleton(id: string): Promise<{ scene: Object3D; rig: PersonRig }> {
  const bytes = await loadCharacterFile(id);
  assert.ok(bytes);
  const doc = glbJson(bytes) as { nodes: Node[]; skins: { joints: number[] }[]; scenes: { nodes: number[] }[] };
  const joints = new Set(doc.skins[0]!.joints), made = new Map<number, Object3D>();
  const make = (index: number): Object3D => {
    const node = doc.nodes[index]!, object = joints.has(index) ? new Bone() : new Group();
    object.name = node.name ?? "";
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
    for (const child of node.children ?? []) object.add(make(child));
    made.set(index, object);
    return object;
  };
  const scene = new Group();
  for (const index of doc.scenes[0]!.nodes) scene.add(make(index));
  return { scene, rig: personRig(scene) };
}

const skinOf = (id: string, pose: "standing" | "seated"): MeshSkin => {
  const look = lookModel("person", id, pose), skin = look?.close[0]?.skin ?? look?.near[0]?.skin;
  assert.ok(skin, id + " " + pose);
  return skin;
};

// A posture posed on the character as the layer poses it, read back in the look's units (the look's frame turned to
// the character's: +Y up as before, the look's ahead along the character's +Z).
function posed(rig: PersonRig, id: string, skin: MeshSkin, pose: Float32Array): Map<string, [number, number, number]> {
  const scale = restLegLength(skinOf(id, "standing").rest) / rig.legLength;
  const places = poseRig(rig, rigTargets(skin.rest, pose), 1 / scale);
  return new Map([...places].map(([name, p]) => [name, [p.z * scale, p.y * scale, -p.x * scale]]));
}
const acted = (skin: MeshSkin, id: string, place: RestPlace): Float32Array =>
  skinMatrices(skin.rest, act({ id, t: 40, rest: skin.rest, measures: skin.measures, place }).solved, new Float32Array(poseFloats));
const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

test("a character finds the contract's joints by name, whatever the loader made of the dots", async () => {
  const { scene, rig } = await skeleton("almagro/julian");
  assert.ok(rig.bones.size >= 31);
  assert.ok(rig.legLength > .8 && rig.legLength < 1, String(rig.legLength));
  scene.traverse((node) => { node.name = node.name.replace(".", ""); });
  assert.equal(personRig(scene).bones.get("wrist.L")?.name, "wristL");
  const bare = new Group().add(new Bone());
  assert.throws(() => personRig(bare), /no joint/);
});

test("each posture puts the character's hips, feet and hands where the look's are", async () => {
  for (const [id, character] of [["julian", "almagro/julian"], ["mara", "almagro/mara"], ["alma", "almagro/child"]] as const) {
    const { rig } = await skeleton(character), standing = skinOf(id, "standing"), seated = skinOf(id, "seated");
    const target = (skin: MeshSkin, pose: Float32Array) => rigTargets(skin.rest, pose);
    // Standing still and mid-stride the feet are on the ground and the hips at the look's.
    for (const step of [0, .8]) {
      const pose = peopleMotion(standing, step, step ? .6 : 1, [], {}), at = posed(rig, id, standing, pose), look = target(standing, pose);
      for (const [i, side] of (["L", "R"] as const).entries())
        assert.ok(distance(at.get("foot." + side)!, look.legs[i]!.end) < .03, `${id} step ${step} foot ${side}`);
      assert.ok(Math.abs(at.get("root")![1] - look.pelvis[1]) < .01, `${id} step ${step} hips`);
    }
    // On a sofa and at a desk: the hips on the seat, the feet on the floor in front.
    for (const place of [{ kind: "sofa", armrest: 1, ...sofaMeasures }, { kind: "desk", act: "tinker" }] satisfies RestPlace[]) {
      const pose = acted(seated, id, place), at = posed(rig, id, seated, pose), look = target(seated, pose);
      assert.ok(Math.abs(at.get("root")![1] - look.pelvis[1]) < .01, `${id} ${place.kind} hips`);
      for (const [i, side] of (["L", "R"] as const).entries()) {
        const foot = at.get("foot." + side)!;
        assert.ok(Math.abs(foot[1] - look.legs[i]!.end[1]) < .05, `${id} ${place.kind} foot ${side} on the floor: ${foot[1]}`);
        assert.ok(foot[0] > at.get("root")![0] + .1, `${id} ${place.kind} foot ${side} ahead of the hips`);
      }
    }
    // Asleep the body lies along the bed: head and hips at about one height, far apart.
    const cover = { edge: 0, id: "bed", width: .5, offset: 0, length: 1.2, height: .1 };
    const asleep = posed(rig, id, standing, sleeperMatrices(standing, bedMotion(cover, id, 7 * 60), 1, 0));
    const head = asleep.get("head")!, hips = asleep.get("root")!;
    assert.ok(Math.abs(head[1] - hips[1]) < .12 && Math.hypot(head[0] - hips[0], head[2] - hips[2]) > .25, `${id} lies down`);
    // Applauding, the hands meet in front of the chest.
    const clap = posed(rig, id, standing, acted(standing, id, { kind: "stand", act: "applaud" }));
    const wrists = distance(clap.get("wrist.L")!, clap.get("wrist.R")!), chest = clap.get("spine01")!;
    assert.ok(wrists < .14, `${id} hands together: ${wrists}`);
    assert.ok(clap.get("wrist.L")![0] > chest[0] + .05, `${id} hands ahead`);
  }
});
