import { readdir } from "node:fs/promises";
import { afterEach, expect, it } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera, MODEL_PER_METRE, VEHICLE_SIZES } from "../layout/index.ts";
import { BodyDraws } from "./body-draws.ts";
import { SceneMaterials } from "./scene-material.ts";
import { ModelSurfaces } from "./model-surfaces.ts";
import { trafficInstances } from "./traffic-models.ts";
import { rollingParts } from "./traffic-rig.ts";
import { loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";

afterEach(() => pinQuality(null));

it("keeps other meshes on the existing shader and releases both texture representations", () => {
  pinQuality("high");
  const scene = new SceneMaterials();
  expect(scene.model(true,"solid").defines).not.toHaveProperty("AUTHORED_SURFACE");
  expect(scene.surface("solid").defines).toHaveProperty("AUTHORED_SURFACE");
  pinQuality("low");
  expect(scene.surface("solid")).toBe(scene.model(true,"solid"));
  scene.dispose();
  for (const compressed of [false,true]) {
    const resources = new ModelSurfaces();
    resources.prepare(compressed);
    const { surfaceAtlas, radianceMap } = resources.uniforms;
    expect("isCompressedTexture" in surfaceAtlas.value!).toBe(compressed);
    expect(radianceMap.value!.mipmaps).toHaveLength(8);
    let disposed = 0;
    for (const texture of [surfaceAtlas.value!,radianceMap.value!]) texture.addEventListener("dispose", () => { disposed++; });
    resources.dispose();
    expect(disposed).toBe(2);
  }
});

it("exports matched close and distant variants with seats inside the body", async () => {
  const keys = await readdir(new URL("./vehicles/", import.meta.url));
  const names = keys.filter(key => key.endsWith("-near.glb")).map(key => key.slice(0,-9));
  expect(names).toContain("cargo-bike");
  expect(names).toContain("gvb-15g");
  expect(names).toContain("sbahn-br481");
  for (const name of names) {
    await Promise.all(["near","far"].map(detail => loadVehicleFile(name + "-" + detail)));
    const road = ["cart","carriage","ox-wagon","ox-long","sedan","hatchback","compact-hatchback","kei","van","taxi","tall-taxi","cab-over","sloep",
      "sloep-wood","tour-boat","tour-boat-green","sailboat","bicycle","omafiets","racer-bike","cargo-bike","e-bike","moped","e-moped","ferry"];
    const part = { name, unit: 1, section: road.includes(name) ? "body" as const : "cab" as const };
    const close = vehicleAsset(part,true)!, far = vehicleAsset(part,false)!;
    expect(close.body.vertices.length,name).toBeGreaterThan(far.body.vertices.length);
    expect(close.body.surfaceData?.length,name).toBe(close.body.vertices.length / 6 * 4);
    expect(far.body.surfaceData).toBeUndefined();
    const bounds = [0,1,2].map(axis => {
      const values = close.body.vertices.filter((_,index) => index % 6 === axis);
      return [Math.min(...values),Math.max(...values)] as const;
    });
    for (const [x,y,z] of close.seats) [x,y,z].forEach((value,axis) => {
      const [low,high] = bounds[axis]!;
      expect(value,name).toBeGreaterThan(low);
      expect(value,name).toBeLessThan(high);
    });
    if (name in VEHICLE_SIZES) {
      const size = VEHICLE_SIZES[name as keyof typeof VEHICLE_SIZES];
      expect(Math.abs(bounds[0]![1]-bounds[0]![0]-size.length),name).toBeLessThan(.16);
    }
  }
});

it("instances the same textured car with different lamps and rolls its four wheels", async () => {
  pinQuality("high");
  await loadVehicleFile("sedan-near");
  const camera = eyeCamera([0,2,9],0,.1,40,1280,800);
  const traffic = trafficInstances([false,true].map((braking,index) => ({
    mode: "drive", id: "car"+index, at: [index,0,0], driver: "driver"+index,
    motion: () => ({ travel: 12, speed: 4, sprung: 0, turnRate: 0, signal: 1 as const, braking }),
  })));
  const [first,second] = vehicleFrame(traffic,camera)!;
  expect(first!.mesh).not.toBe(traffic[0]!.mesh);
  expect(first!.mesh).toBe(second!.mesh);
  expect(first!.palette![0]).not.toBe(second!.palette![0]);
  expect(first!.canopy?.mesh.surfaceData?.length).toBeGreaterThan(0);
  expect(first!.riders?.[0]?.id).toBe("driver0");
  for (const car of [first!,second!]) {
    const rider = car.riders![0]!;
    const heights = rider.fallbackMesh.vertices.filter((_,key) => key%6===1)
      .map(value => (value*rider.scale+rider.at[1]!)/MODEL_PER_METRE);
    expect(Math.max(...heights)).toBeLessThan(VEHICLE_SIZES.sedan.height-.1);
    expect(Math.min(...heights)).toBeGreaterThan(.13);
  }
  expect(rollingParts(first!,80)).toHaveLength(5);
  const shape = Float32Array.from(first!.mesh.vertices);
  const draws = new BodyDraws();
  const batches = draws.draw([first!,second!].map(item => ({ shape, surface: item.mesh.surfaceData!, at: [0,0,0],
    scale: MODEL_PER_METRE, turn: [1,0], step: 0, ink: [1,1,1], deformation: null })));
  expect(batches).toHaveLength(1);
  expect(batches[0]!.instanceCount).toBe(2);
  expect(batches[0]!.getAttribute("surface").count).toBe(shape.length/6);
  draws.dispose();
});

it("keeps the authored tram open when separate moving leaves are in use", async () => {
  await loadVehicleFile("gvb-15g-near");
  const part = { name: "gvb-15g", unit: 1, section: "cab" as const };
  const open = vehicleAsset({ ...part, doors: [] },true)!;
  const closed = vehicleAsset({ ...part, doors: [0] },true)!;
  const leaf = vehicleAsset({ ...part, section: "door" },true)!;
  expect(closed.body.vertices.length-open.body.vertices.length).toBe(4*leaf.body.vertices.length);
  expect(closed.glass!.vertices.length-open.glass!.vertices.length).toBe(4*leaf.glass!.vertices.length);
  const pantograph = vehicleAsset({ ...part, section: "middle", pantograph: "up" },true)!;
  expect(Math.max(...pantograph.body.vertices.filter((_,index) => index%6 === 1))).toBeCloseTo(4.69945,2);
});
