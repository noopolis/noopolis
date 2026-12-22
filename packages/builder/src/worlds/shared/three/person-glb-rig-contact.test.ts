import { CITY_UNIT, customLook } from "@noopolis/model";
import { Quaternion, SkinnedMesh, Vector3 } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { afterEach, beforeAll, expect, it } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera, MODEL_PER_METRE, restLegLength, rigTargets } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { cityMesh } from "./city-mesh.ts";
import { standingSkin, untexturedBase } from "./custom-layer-fit-test-support.ts";
import { peopleMotion } from "./people-motion.ts";
import { applyCustomLook } from "./person-custom.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import type { TrafficInstance } from "./traffic-models.ts";
import { bindFleetPart, loadVehicleFile } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";

beforeAll(async () => {
  await Promise.all([preloadBodyModels(["far", "people-mid", "people-near"]), loadVehicleFile("sbahn-br481-near"), loadVehicleFile("sbahn-br481-far")]);
});

afterEach(() => pinQuality(null));

const id = "worker-1";
function passenger() {
  pinQuality("high");
  const mesh = cityMesh(), raw = cityMesh(), scale = 1 / CITY_UNIT;
  raw.radius = 10;
  mesh.looks = Object.assign(() => "person" as const, { character: () => "custom/woman" });
  const car: TrafficInstance = {
    id: "s7/0", mode: "train", model: "train", at: [0, 0, 0], heading: 0, turn: [1, 0], scale, step: 0, ink: [1, 1, 1],
    mesh: bindFleetPart(raw, { name: "sbahn-br481", section: "cab", unit: 1, tail: true }),
    fleet: { index: 0, count: 1, looks: mesh.looks, pose: { id: "s7", mode: "rail", vehicleModel: "sbahn-br481", passengers: [id], riderCount: 1 } },
  };
  const camera = eyeCamera([0, 2 * scale, 16 * scale], 0, .05, 50, 1280, 720);
  const traffic = vehicleFrame([car], camera)!;
  const frame = robotBodyFrame({ w: 800, h: 800, scale: 540, down: [0, -1, 0], project: () => ({ x: 400, y: 400, depth: 0 }) }, mesh, null, traffic, 64, id, { tick: 2, idle: 50 });
  const part = frame.traffic!.find((p) => "character" in p && p.character);
  if (!part || !("character" in part) || !part.character) throw Error("No authored passenger");
  return { size: part.scale / scale, draw: part.character };
}

it("sizes an authored passenger in the same metres as the standing pedestrian", () => {
  const { size, draw } = passenger(), model = lookModel("person", id, "standing", false)!;
  const skin = model.close[0]?.skin ?? model.near[0]!.skin!;
  expect(size * draw.legs).toBeCloseTo(restLegLength(skin.rest) * model.scale / MODEL_PER_METRE, 6);
});

for (const [character, legs] of [["custom/man", 1], ["custom/woman", -1]] as const) {
  it(`keeps ${character}'s fitted fabric continuous at the knee in the bind pose`, async () => {
    const base = await untexturedBase(character), scene = clone(base.scene);
    const look = customLook({ id, age: 36, character, appearance: { body: { legs, hips: legs, build: 0 } } })!;
    const mesh = scene.getObjectByName("trousers") as SkinnedMesh;
    const index = (name: string) => mesh.skeleton.bones.findIndex(b => b.name.replace(".", "") === name);
    const thigh = index("thighL"), shin = index("shinL"), joint = mesh.skeleton.bones[shin]!.getWorldPosition(new Vector3());
    applyCustomLook(scene, base.info.customization!, look);
    scene.updateMatrixWorld(true);
    // The same bind-space point carried by either bone must still meet at the knee after a length edit.
    const carry = (slot: number) => joint.clone().applyMatrix4(mesh.skeleton.boneInverses[slot]!).applyMatrix4(mesh.skeleton.bones[slot]!.matrixWorld);
    expect(carry(thigh).distanceTo(carry(shin))).toBeLessThan(.0001);
  });

  it(`keeps ${character}'s knees round and shoes grounded through an S7 rise`, async () => {
    const base = await untexturedBase(character), scene = clone(base.scene);
    applyCustomLook(scene, base.info.customization!, customLook({ id, age: 36, character, appearance: { body: { legs, hips: legs, build: legs } } })!);
    const rig = personRig(scene), { size, draw } = passenger(), scale = rig.legLength / draw.legs;
    const targets = rigTargets(draw.rest, draw.pose, draw.surfaces), standing = await standingSkin(id);
    const from = rigTargets(standing.rest, peopleMotion(standing, 0, 0, [], {}));
    targets.from = { targets: from, ratio: draw.legs / restLegLength(standing.rest) };
    const mesh = scene.getObjectByName("trousers") as SkinnedMesh, shoes = scene.getObjectByName("shoes") as SkinnedMesh;
    const hinge = rig.rest.get("shin.L")!, band: number[] = [];
    const vertex = (i: number) => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < mesh.geometry.getAttribute("position").count; i++) {
      const p = vertex(i);
      if (p.x > 0 && Math.abs(p.y - hinge.y) < .03) band.push(i);
    }
    const depth = (dir: Vector3) => {
      const d = band.map(i => vertex(i).dot(dir));
      return Math.max(...d) - Math.min(...d);
    };
    expect(band.length).toBeGreaterThan(10);
    const straight = depth(new Vector3(0, 0, 1)), floor = targets.floor! * scale;
    const owner = shoes.geometry.getAttribute("skinIndex"), weights = shoes.geometry.getAttribute("skinWeight");
    const feet = Array.from({ length: owner.count }, (_, i) => {
      let best = 0;
      for (let j = 1; j < 4; j++) if (weights.getComponent(i, j) > weights.getComponent(i, best)) best = j;
      return shoes.skeleton.bones[owner.getComponent(i, best)]!.name.endsWith("L") ? 0 : 1;
    });
    let last: Quaternion | undefined;
    for (let k = 96; k >= 0; k--) {
      const at = poseRig(rig, { ...targets, settled: k / 96, stand: [.11 / size, 0, legs * .48 / size], facing: [1, 0, 0] }, scale);
      scene.updateMatrixWorld(true);
      const hip = at.get("thigh.L")!, knee = at.get("shin.L")!, ankle = at.get("foot.L")!;
      const left = hip.clone().sub(at.get("thigh.R")!).normalize();
      expect(ankle.clone().sub(at.get("foot.R")!).dot(left)).toBeGreaterThan(.09);
      expect(knee.clone().sub(at.get("shin.R")!).dot(left)).toBeGreaterThan(.09);
      const upper = knee.clone().sub(hip), lower = ankle.clone().sub(knee);
      expect(upper.length()).toBeCloseTo(hinge.distanceTo(rig.rest.get("thigh.L")!), 6);
      expect(lower.length()).toBeCloseTo(hinge.distanceTo(rig.rest.get("foot.L")!), 6);
      expect(upper.angleTo(lower)).toBeGreaterThan(.07);
      const out = upper.normalize().sub(lower.normalize()).normalize();
      const forward = new Vector3(0, 0, 1).applyQuaternion(rig.bones.get("root")!.quaternion);
      expect(out.dot(forward)).toBeGreaterThan(.25);
      const turn = rig.bones.get("thigh.L")!.getWorldQuaternion(new Quaternion());
      if (last) expect(turn.angleTo(last)).toBeLessThan(.25);
      last = turn;
      const low = [Infinity, Infinity];
      feet.forEach((side, i) => {
        const p = shoes.getVertexPosition(i, new Vector3()).applyMatrix4(shoes.matrixWorld);
        low[side] = Math.min(low[side]!, p.y);
      });
      // Garment vertices over the seat must clear its corner as both knees swing around it.
      const metre = scale / size, seat = targets.seat! * scale;
      let gap = Infinity;
      for (let i = 0; i < mesh.geometry.getAttribute("position").count; i++) {
        const p = vertex(i);
        if (Math.abs(p.x) < .235 * metre && p.z > -.15 * metre && p.z < targets.front! * scale) gap = Math.min(gap, p.y - seat);
      }
      expect(gap).toBeGreaterThan(-.004 * metre);
      if (k === 96) {
        expect(gap).toBeLessThan(.003 * metre);
        expect(Math.max(...low.map(y => Math.abs(y - floor)))).toBeLessThan(.003);
        expect(depth(out) / straight).toBeGreaterThan(.9);
        expect(depth(out) / straight).toBeLessThan(1.15);
      }
      // At least one foot must support the body once it has risen off the seat.
      if (k < 52) expect(Math.abs(Math.min(...low) - floor)).toBeLessThan(.004);
    }
  });
}

it("keeps a straight bind leg forward and at its fitted length even with a reversed knee guide", async () => {
  const base = await untexturedBase("custom/man"), scene = clone(base.scene), standing = await standingSkin(id);
  const shin = scene.getObjectByName("shinL")!, foot = scene.getObjectByName("footL")!;
  shin.position.set(0, -.38, 0);
  foot.position.set(0, -.45, 0);
  const rig = personRig(scene), targets = rigTargets(standing.rest, peopleMotion(standing, 0, 0, [], {}));
  targets.legs[0].middle[0] = targets.legs[0].root[0] - .2;
  const at = poseRig(rig, targets, rig.legLength / restLegLength(standing.rest));
  const hip = at.get("thigh.L")!, knee = at.get("shin.L")!, ankle = at.get("foot.L")!;
  expect(knee.distanceTo(hip)).toBeCloseTo(.38, 6);
  expect(knee.distanceTo(ankle)).toBeCloseTo(.45, 6);
  expect(knee.z).toBeGreaterThan((hip.z + ankle.z) / 2);
});

it("keeps a trouser cuff on the shin and each wearer's knee bend independent", async () => {
  const base = await untexturedBase("custom/woman"), template = base.scene;
  const mesh = template.getObjectByName("trousers") as SkinnedMesh;
  const original = mesh.geometry, ids = original.getAttribute("skinIndex"), weights = original.getAttribute("skinWeight");
  const foot = mesh.skeleton.bones.findIndex(b => b.name === "footL"), shin = mesh.skeleton.bones.findIndex(b => b.name === "shinL");
  const height = mesh.skeleton.bones[foot]!.getWorldPosition(new Vector3()).y;
  const cuff = Array.from({ length: ids.count }, (_, i) => i).find(i => {
    const p = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld);
    return p.x > 0 && p.y > height + .05 && p.y < height + .08;
  })!;
  // Some exports place the entire cuff on the shoe. An ankle turn must leave the fabric above it upright.
  ids.setXYZW(cuff, foot, 0, 0, 0);
  weights.setXYZW(cuff, 1, 0, 0, 0);
  personRig(template);
  const scene = clone(template), rig = personRig(scene), other = scene.getObjectByName("trousers") as SkinnedMesh;
  expect(other.geometry).toBe(mesh.geometry);
  expect(other.geometry).not.toBe(original);
  expect(weights.getX(cuff)).toBe(1);
  const index = mesh.geometry.getAttribute("skinIndex"), weight = mesh.geometry.getAttribute("skinWeight");
  const calf = [0, 1, 2, 3].find(i => index.getComponent(cuff, i) === shin)!;
  expect(weight.getComponent(cuff, calf)).toBeGreaterThan(.95);
  expect([0, 1, 2, 3].reduce((sum, i) => sum + weight.getComponent(cuff, i), 0)).toBeCloseTo(1);
  rig.bones.get("shin.L")!.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2);
  rig.bendKnees();
  expect(other.morphTargetInfluences![0]).toBeCloseTo(1);
  expect(other.morphTargetInfluences![1]).toBeCloseTo(0);
  expect(mesh.morphTargetInfluences).toEqual([0, 0]);
});
