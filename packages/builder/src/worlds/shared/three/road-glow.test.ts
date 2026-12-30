import { afterEach, beforeAll, expect, it } from "vitest";
import { Box3, Vector3, type InstancedMesh, type Object3D } from "three";
import { pinQuality, setRenderLook, type RenderLook } from "../../core/index.ts";
import { eyeCamera } from "../layout/index.ts";
import { cityMesh } from "./city-mesh.ts";
import { RoadGlows } from "./road-glow.ts";
import type { RoadGlow, SceneLighting } from "./scene-frame.ts";
import { bindFleetPart, loadVehicleFile } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";

const lighting = (glow: number): SceneLighting => ({ gain: [1, 1, 1], glow, spill: 0 } as SceneLighting);
beforeAll(() => Promise.all(["bvg-flexity-near", "bvg-flexity-far"].map(loadVehicleFile)));
afterEach(() => { pinQuality(null); setRenderLook("current"); });

function thrown(look: RenderLook, glow: number, tail = false): readonly RoadGlow[] | undefined {
  pinQuality("high");
  setRenderLook(look);
  const light = lighting(glow), mesh = bindFleetPart(cityMesh(), { name: "bvg-flexity", unit: 1, section: "cab", tail });
  mesh.radius = 10;
  vehicleFrame([{ mesh, at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, ink: [1, 1, 1] }], eyeCamera([0, 2, 10], 0, 0, 45, 1280, 720), light);
  return light.glows;
}

it("throws light on the road from a tram after dusk, in the Detailed look alone", () => {
  expect(thrown("detailed", 1)!.some(({ kind }) => kind === "cabin")).toBe(true);
  expect(thrown("detailed", 0)).toBeUndefined();
  expect(thrown("current", 1)).toBeUndefined();
});

const piece = { at: [10, 0, 5], turn: [0, 1], from: -3, to: 3, side: .5 };
function laid(glows: RoadGlow[], eye = new Vector3()): { box: Box3; count: number } {
  const layer = new RoadGlows({ value: [1, 0, 0] }), target: Object3D[] = [];
  layer.emit(glows, eye, lighting(1), target);
  const mesh = target[0] as InstancedMesh, count = mesh.count;
  mesh.computeBoundingBox();
  const box = mesh.boundingBox!.clone();
  layer.dispose();
  return { box, count };
}

it("lays the light of a room beside the vehicle, on both hands", () => {
  const { box } = laid([{ ...piece, kind: "cabin" }]);
  expect(box.min.x).toBeLessThan(9);
  expect(box.max.x).toBeGreaterThan(11);
  expect(box.min.z).toBeLessThan(2);
  expect(box.max.z).toBeGreaterThan(8);
});

it("draws the nearest lights first when a street has more than it can lay", () => {
  const row = Array.from({ length: 200 }, (_, i): RoadGlow => ({ ...piece, at: [200 - i, 0, 0], kind: "cabin" }));
  const { box, count } = laid(row);
  expect(count).toBe(64);
  expect(box.max.x).toBeLessThan(70);
});
