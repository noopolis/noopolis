import { pinQuality } from "../../core/index.ts";
import { CITY_UNIT, customLook } from "@noopolis/model";
import { SkinnedMesh, Vector3 } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { afterEach, beforeAll, expect, it } from "vitest";
import { eyeCamera, MODEL_PER_METRE, restLegLength } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { cityMesh } from "./city-mesh.ts";
import { untexturedBase } from "./custom-layer-fit-test-support.ts";
import { applyCustomLook } from "./person-custom.ts";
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
}
