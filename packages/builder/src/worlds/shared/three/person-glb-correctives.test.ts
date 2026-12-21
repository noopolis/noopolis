import { readFile, readdir, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Mesh, Quaternion, SkinnedMesh, Vector3 } from "three";
import { customLook } from "@noopolis/model";
import { drawnPositions, posedWearer, standingSkin, untexturedBase, untexturedCharacter } from "./custom-layer-fit-test-support.ts";
import { personRig } from "./person-glb-rig.ts";
import { checkCorrectives, correctivesJson, driveCorrectives, knownCorrectives, poseCorrectives, targetFingerprint,
  type CorrectiveSpec } from "./person-glb-correctives.ts";

// Both upper arms pointing down their rest axis (-Y), and a mesh with one unnamed target an arm, the left keyed to its
// arm swung 60 degrees ahead and the right to its arm swung 60 degrees back.
function arm() {
  const scene = new Group(), bones = new Map<string, Bone>();
  for (const side of ["L", "R"]) {
    const upper = new Bone(), lower = new Bone();
    upper.name = "upperarm" + side; lower.name = "lowerarm" + side; lower.position.set(0, -.3, 0); upper.add(lower); scene.add(upper);
    bones.set("upperarm." + side, upper); bones.set("lowerarm." + side, lower);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0], 3));
  geometry.morphAttributes["position"] = [new Float32BufferAttribute([0, 0, .01], 3), new Float32BufferAttribute([0, 0, -.01], 3)];
  const mesh = new Mesh(geometry);
  mesh.name = "sleeve"; mesh.updateMorphTargets(); scene.add(mesh);
  const swing = (degrees: number) => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -degrees * Math.PI / 180);
  const way = (degrees: number) => new Vector3(0, -1, 0).applyQuaternion(swing(degrees)).toArray();
  const spec: CorrectiveSpec = { mesh: "sleeve", version: targetFingerprint(geometry), width: .4, drivers: [
    { joint: "upperarm.L", keys: [{ way: way(60), target: 0 }] }, { joint: "upperarm.R", keys: [{ way: way(-60), target: 1 }] }] };
  return { scene, upper: bones.get("upperarm.L")!, mesh, swing, spec, bones };
}
const weight = (mesh: Mesh) => mesh.morphTargetInfluences![0]!;

describe("pose correctives", () => {
  it("draws the authored mesh at rest, the full corrective at its key, part of it between and none far away", () => {
    const { scene, upper, mesh, swing, spec, bones } = arm(), list = poseCorrectives(scene, bones, [spec]);
    driveCorrectives(list);
    expect(weight(mesh)).toBeLessThan(2e-3);
    upper.quaternion.copy(swing(60)); driveCorrectives(list);
    expect(weight(mesh)).toBeGreaterThan(.99);
    upper.quaternion.copy(swing(30)); driveCorrectives(list);
    expect(weight(mesh)).toBeGreaterThan(.1); expect(weight(mesh)).toBeLessThan(.9);
    upper.quaternion.copy(swing(170)); driveCorrectives(list);
    expect(weight(mesh)).toBeLessThan(1e-3);
  });

  it("drives nothing on a mesh whose targets are another version", () => {
    const { scene, bones, spec } = arm();
    expect(poseCorrectives(scene, bones, [{ ...spec, version: "1:00000000" }])).toEqual([]);
  });

  it("rejects bad directions, widths, targets and missing or doubled arm drivers before use", () => {
    const { scene, mesh, bones, spec } = arm(), key = spec.drivers[0]!.keys[0]!;
    const bad = (change: Partial<CorrectiveSpec> | CorrectiveSpec["drivers"]): CorrectiveSpec =>
      Array.isArray(change) ? { ...spec, drivers: change } : { ...spec, ...change };
    const right = spec.drivers[1]!;
    const keys = (...list: { way: readonly number[]; target: number }[]) => [{ joint: "upperarm.L" as const, keys: list }, right];
    for (const [broken, why] of [
      [bad({ width: Infinity }), /width/], [bad({ width: 0 }), /width/], [bad({ width: Number.NaN }), /width/],
      [bad(keys({ way: [0, 0, 0], target: 0 })), /direction/], [bad(keys({ way: [Number.NaN, -1, 0], target: 0 })), /direction/],
      [bad(keys({ way: [0, -2, 0], target: 0 })), /direction/], [bad(keys(key, key)), /twice/],
      [bad(keys({ ...key, target: 2 })), /target 2/], [bad(keys({ ...key, target: .5 })), /target/], [bad(keys({ ...key, target: 1 })), /target 1 twice/],
      [bad([{ joint: "wrist.L", keys: [key] }, right]), /joint/], [bad(keys()), /no keys/],
      [bad([spec.drivers[0]!]), /no driver for upperarm.R/], [bad([right]), /no driver for upperarm.L/],
      [bad([...spec.drivers, { joint: "upperarm.L", keys: [{ ...key, target: 1 }] }]), /upperarm.L twice/],
    ] as const) {
      expect(() => poseCorrectives(scene, bones, [broken]), String(why)).toThrow(why);
      expect(mesh.morphTargetInfluences![0]).toBe(0);
    }
    for (const spec of knownCorrectives) checkCorrectives(spec, spec.drivers.reduce((n, d) => n + d.keys.length, 0));
  });
});

describe("the custom man's jacket correctives", async () => {
  const base = await untexturedBase("custom/man"), skin = await standingSkin("stage-man");
  const look = customLook({ id: "m", age: 36, character: "custom/man", appearance: { wear: { layers: ["jacket"] } } })!;
  const jacketOf = (scene: Group | ReturnType<typeof posedWearer>) => scene.getObjectByName("jacket") as SkinnedMesh;

  it("binds the committed model's jacket to its own version and moves it in a swing", () => {
    const wearer = posedWearer(base, look, { skin, step: 1, passing: 0 }), rig = personRig(wearer);
    expect(targetFingerprint(jacketOf(wearer).geometry), "a stale fit file: rerun with NOOPOLIS_UPDATE_CORRECTIVES=1")
      .toBe(knownCorrectives[0]!.version);
    expect(rig.correctives.map((d) => d.bone.name)).toEqual(["upperarmL", "upperarmR"]);
    expect(Math.max(...jacketOf(wearer).morphTargetInfluences!)).toBeGreaterThan(.5);
  });

  // NOOPOLIS_UPDATE_CORRECTIVES=1 restamps the committed fit file after the model changes; set to a fit's JSON path
  // (mesh, width, drivers) it writes that fit instead. The same inputs always give the same bytes.
  it("keeps a fit file stamped with the model's own version, written again byte for byte", async () => {
    const file = new URL("characters/custom-man-correctives.json", import.meta.url), update = process.env.NOOPOLIS_UPDATE_CORRECTIVES;
    const committed = await readFile(file, "utf8"), jacket = jacketOf(base.scene);
    const fit = JSON.parse(update && update !== "1" ? await readFile(update, "utf8") : committed) as CorrectiveSpec;
    const spec: CorrectiveSpec = { mesh: fit.mesh, version: targetFingerprint(jacket.geometry), width: fit.width, drivers: fit.drivers };
    checkCorrectives(spec, jacket.morphTargetInfluences!.length);
    if (update) await writeFile(file, correctivesJson(spec));
    else expect(correctivesJson(spec), "a stale fit file: rerun with NOOPOLIS_UPDATE_CORRECTIVES=1").toBe(committed);
    expect(committed).not.toMatch(/\d{4}-\d{2}-\d{2}|\/Users\/|\/home\/|[A-Z]:\\/);
  });

  it("drives no other committed character", async () => {
    const files = (await readdir(new URL("characters/", import.meta.url))).filter((f) => f.endsWith(".glb") && f !== "custom-man.glb");
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      expect(personRig((await untexturedCharacter(file)).scene).correctives, file).toEqual([]);
    }
  });

  it("draws every posed jacket vertex as plain skinning with its targets at rest, as an older loader does", () => {
    const wearer = posedWearer(base, look, { skin, step: 1, passing: 0 }), jacket = jacketOf(wearer);
    jacket.morphTargetInfluences!.fill(0);
    const still = drawnPositions(jacket);
    const plain = jacket.geometry.clone();
    plain.morphAttributes = {};
    jacket.geometry = plain; jacket.updateMorphTargets();
    const skinned = drawnPositions(jacket);
    expect(still.length / 3).toBe(2206);
    expect(Math.max(...still.map((v, i) => Math.abs(v - skinned[i]!)))).toBeLessThan(1e-6);
  });

  it("leaves a model without targets, or with changed ones, as plain skinning", () => {
    for (const change of [(g: BufferGeometry) => { g.morphAttributes = {}; },
      (g: BufferGeometry) => { const t = g.morphAttributes["position"]![0]!; t.setX(0, t.getX(0) + 1e-3); }]) {
      const wearer = posedWearer(base, look), jacket = jacketOf(wearer), geometry = jacket.geometry.clone();
      geometry.morphAttributes = Object.fromEntries(Object.entries(jacket.geometry.morphAttributes).map(([k, list]) => [k, (list ?? []).map((a) => a.clone())]));
      change(geometry);
      jacket.geometry = geometry; jacket.updateMorphTargets();
      expect(personRig(wearer).correctives).toEqual([]);
    }
  });
});
