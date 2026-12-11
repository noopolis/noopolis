import assert from "node:assert/strict";
import type { BufferAttribute, InterleavedBufferAttribute } from "three";
import { gzipSync } from "node:zlib";
import { loadBodyFile } from "#body-models";
import { beforeAll, test } from "vitest";
import { BodyDraws } from "./body-draws.ts";
import { SceneMaterials } from "./scene-material.ts";
import { pinQuality } from "../../core/index.ts";
import { bone, poseFloats } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";

beforeAll(async () => preloadBodyModels(["people-mid", "people-near"]));

test("the compressed close kit stays below the previous people download without dropping the sculpt", async () => {
  const bytes = await loadBodyFile("people-near");
  assert.ok(bytes.length < 250000);
  assert.ok(gzipSync(bytes).length < 60000);
  assert.equal(lookModel("person", "walk-29")!.close[3]!.vertexCount, 9620 * 3);
});

test("the glasses bridge each lens rim to its temple without a gap", () => {
  for (const glasses of ["round", "square", "sun"] as const) {
    const profile = { presents: "woman", years: 34, picks: { glasses }, key: glasses } as const;
    const plain = lookModel("person", "mara", "seated", false, undefined,
      { ...profile, picks: { glasses: "none" }, key: "no-frames" })!;
    const worn = lookModel("person", "mara", "seated", false, undefined, profile)!;
    for (const level of ["near", "close"] as const) {
      const frames = worn[level].find(part => !plain[level].includes(part));
      assert.equal(frames?.skin?.bone, bone.head);
      for (const sign of [-1, 1]) for (let z = .035; z < .049; z += .001) {
        assert.ok(frames!.faces.some(({ points }) =>
          points.some(p => p[2]! * sign <= z && p[0]! > .046) && points.some(p => p[2]! * sign >= z && p[0]! > .046)),
        glasses + " missing a hinge at " + z);
      }
    }
  }
});

test("only close people carry grain, skin tone and roughness in the surface atlas", () => {
  const look = lookModel("person", "walk-29")!;
  assert.ok([look.mid, ...look.near].every((part) => !part.surfaceData));
  const finishes = new Set<number>();
  let warm = 0, cool = 0, gloss = 0, matte = 0;
  for (const mesh of look.close) {
    const data = mesh.surfaceData;
    if (!data) continue;
    assert.equal(data.length, mesh.vertexCount * 4);
    assert.ok(data.every(Number.isFinite));
    for (let i = 0; i < data.length; i += 4) {
      const finish = data[i + 3]!, roughness = data[i + 2]!;
      finishes.add(finish);
      if (finish <= -1.8) continue;
      if (finish < -1.3) warm++;
      if (finish > -.9) cool++;
      if (roughness < .5) gloss++;
      if (roughness > .58) matte++;
    }
  }
  assert.ok(finishes.has(-2) && finishes.has(-3), "hair and clothing");
  assert.ok(warm && cool && gloss && matte, "skin colour and gloss must both vary");
});

test("lips keep their colour and only the lower lip follows the jaw across seated and child fits", () => {
  for (const id of ["walk-0", "walk-3", "walk-29", "walk-186"]) for (const pose of ["standing", "seated"] as const) {
    const face = lookModel("person", id, pose, id === "walk-0")!.face("talking")!;
    const surface = face.surfaceData!, rig = face.skin!.buffer!;
    assert.equal(surface.length, face.vertexCount * 4);
    assert.equal(rig.length, face.vertexCount * 2);
    let fixed = 0, moving = 0;
    for (let i = 0; i < face.vertexCount; i++) {
      if (surface[i * 4 + 3] !== -5) continue;
      const second = rig[2 * i + 1]!;
      assert.equal(rig[2 * i], bone.head);
      assert.equal(Math.floor(second), bone.jaw);
      if (second === bone.jaw) fixed++;
      if (second > bone.jaw + .8) moving++;
    }
    assert.ok(fixed > 50 && moving > 50, id + " " + pose);
  }
});

test("the GPU shares smooth skin vertices and reconstructs every material, normal and joint exactly", () => {
  const part = lookModel("person", "walk-29")!.close[3]!, draws = new BodyDraws();
  const shape = new Float32Array(part.vertices), normals = part.normals!, surface = part.surfaceData!, bones = part.skin!.buffer!;
  const [mesh] = draws.draw([{ shape, normals, surface, bones, at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, ink: [1, 1, 1], deformation: null }]);
  assert.ok(mesh);
  const index = mesh.getIndex();
  assert.ok(index);
  assert.equal(index.count, part.vertexCount);
  assert.ok(mesh.getAttribute("position").count < part.vertexCount * .3);
  for (const [name, data, stride, offset] of [["position", shape, 6, 0], ["color", shape, 6, 3], ["normal", normals, 3, 0],
    ["surface", surface, 4, 0], ["bones", bones, 2, 0]] as const) {
    const source: BufferAttribute | InterleavedBufferAttribute = mesh.getAttribute(name);
    for (let i = 0; i < index.count; i++) for (let k = 0; k < source.itemSize; k++)
      assert.equal(source.getComponent(index.getX(i), k), data[i * stride + offset + k]);
  }
  draws.dispose();
});

test("only skinned portraits use the close shader and only sofa sitters request contact planes", () => {
  pinQuality("high");
  const draws = new BodyDraws(), scene = new SceneMaterials();
  try {
    const pose = new Float32Array(poseFloats), seat = pose.slice(), bones = new Float32Array(6), surface = new Float32Array(12);
    seat[0] = .37;
    const instance = () => ({ shape: new Float32Array(18), at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0,
      ink: [1, 1, 1], deformation: null } as const);
    const [far, vehicle, near, portrait] = draws.draw([instance(), { ...instance(), surface },
      { ...instance(), bones, pose }, { ...instance(), bones, surface, pose: seat }]);
    const material = scene.instances("solid", 1, false);
    assert.ok(material(far!).defines.UNSKINNED && material(vehicle!).defines.UNSKINNED);
    assert.ok(!material(near!).defines.UNSKINNED && !material(near!).defines.PORTRAIT);
    assert.ok(material(portrait!).defines.PORTRAIT);
    assert.equal(near!.getAttribute("itemPose").getX(0), 1);
    assert.equal(portrait!.getAttribute("itemPose").getX(0), -2);
    pinQuality("low");
    const plain = scene.instances("solid", 1, false);
    assert.equal(plain(portrait!), plain(near!));
    assert.notEqual(plain(portrait!), plain(far!));
  } finally {
    pinQuality(null);
    draws.dispose();
    scene.dispose();
  }
});
