import { Bone, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { seededLook } from "@noopolis/model";
import { applyCustomLook, tint } from "./person-custom.ts";
import type { Customization } from "./person-glb.ts";

const custom: Customization = {
  schema: "noopolis.person-custom.v1", sex: "woman", face: { jaw: "faceJaw", nose: "faceNose" }, identity: ["identity00"],
  hair: { bob02: "Hair", ponytail01: "Hair:ponytail01" }, wardrobe: { top: "top", jacket: "jacket" }, optional: ["jacket"],
  base: { skin: "#e0ae96", Hair: "#4b3324", "Hair:ponytail01": "#2f2119", top: "#f2e7cb", jacket: "#5b7467" }, exposedBase: [.6, .36, .26],
};

// A base in miniature: a pelvis, a thigh and a shin, a skinned top, a jacket and two hair meshes with morphs.
function base(): Group {
  const root = new Bone(), thigh = new Bone(), shin = new Bone(), foot = new Bone();
  root.name = "root"; thigh.name = "thighL"; shin.name = "shinL"; foot.name = "footL";
  root.position.set(0, 1, 0); thigh.position.set(.1, 0, 0); shin.position.set(0, -.45, 0); foot.position.set(0, -.45, 0);
  root.add(thigh); thigh.add(shin); shin.add(foot);
  const scene = new Group();
  scene.add(root);
  const skinned = (name: string, color: string): SkinnedMesh => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([.15, .8, 0, .05, .8, 0, .1, .7, 0]), 3));
    g.setAttribute("skinIndex", new BufferAttribute(new Uint16Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
    g.setAttribute("skinWeight", new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
    const m = new SkinnedMesh(g, new MeshStandardMaterial({ color }));
    m.name = name;
    scene.add(m);
    scene.updateMatrixWorld(true);
    m.bind(new Skeleton([root, thigh, shin, foot]));
    return m;
  };
  skinned("top", "#ffffff"); skinned("jacket", "#ffffff");
  for (const name of ["Hair", "Hairponytail01", "Skin"]) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
    g.morphAttributes["position"] = [new BufferAttribute(new Float32Array(9), 3), new BufferAttribute(new Float32Array(9), 3), new BufferAttribute(new Float32Array(9), 3)];
    const m = new Mesh(g, new MeshStandardMaterial());
    m.name = name;
    m.morphTargetDictionary = { faceJaw: 0, faceNose: 1, identity00: 2 };
    m.morphTargetInfluences = [0, 0, 0];
    scene.add(m);
  }
  return scene;
}
const mesh = (scene: Group, name: string): Mesh => scene.getObjectByName(name) as Mesh;

describe("applyCustomLook", () => {
  it("sets face morphs, the hair cut, optional layers and per-clone tints", () => {
    const scene = base(), shared = (mesh(scene, "top").material as MeshStandardMaterial);
    const look = { ...seededLook(5, "custom/woman"), hairCut: "ponytail01" as const, layers: [] };
    look.face.jaw = .8; look.identity[0] = -1.5; look.wear.top = "#2f7a7a";
    applyCustomLook(scene, custom, look);
    expect(mesh(scene, "Skin").morphTargetInfluences).toEqual([.8, look.face.nose, -1.5]);
    expect(mesh(scene, "Hair").visible).toBe(false);
    expect(mesh(scene, "Hairponytail01").visible).toBe(true);
    expect(mesh(scene, "jacket").visible).toBe(false);
    const top = mesh(scene, "top").material as MeshStandardMaterial;
    expect(top).not.toBe(shared);
    expect(shared.color.getHexString()).toBe("ffffff");
    expect(top.color.getHex()).toBe(tint("#2f7a7a", "#f2e7cb").getHex());
  });
  it("lengthens the legs by moving joints and widens the hips through the binding only", () => {
    const scene = base(), shinAt = (mesh(scene, "top") as SkinnedMesh).skeleton;
    const look = seededLook(5, "custom/woman");
    look.body = { ...look.body, legs: 1, hips: 1, build: 0, waist: 0, chest: 0, shoulders: 0, arms: 0 };
    const before = (scene.getObjectByName("footL") as Bone).getWorldPosition(new Vector3()).y;
    const inverse = shinAt.boneInverses[0]!.clone();
    applyCustomLook(scene, custom, look);
    scene.updateMatrixWorld(true);
    const after = (scene.getObjectByName("footL") as Bone).getWorldPosition(new Vector3()).y;
    expect(before - after).toBeCloseTo(.45 * .07 * 2, 5);
    expect((scene.getObjectByName("thighL") as Bone).position.x).toBeCloseTo(.1 * 1.08);
    const skeleton = (mesh(scene, "top") as SkinnedMesh).skeleton;
    expect(skeleton.boneInverses[0]!.equals(inverse)).toBe(false);
    expect(skeleton.boneInverses[0]!.elements[0]).toBeCloseTo(1.08);
  });
  it("tints a texture to its target colour", () => {
    const out = new Color("#e0ae96").multiply(tint("#4a2c1a", "#e0ae96"));
    expect(out.getHexString()).toBe(new Color("#4a2c1a").getHexString());
  });
});
