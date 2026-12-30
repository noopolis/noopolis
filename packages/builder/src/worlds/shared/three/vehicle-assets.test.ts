import { readdir } from "node:fs/promises";
import { afterEach, expect, it } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera, MODEL_PER_METRE, VEHICLE_SIZES } from "../layout/index.ts";
import { BodyDraws } from "./body-draws.ts";
import { cityMesh } from "./city-mesh.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { SceneMaterials } from "./scene-material.ts";
import { ModelSurfaces } from "./model-surfaces.ts";
import { trafficInstances } from "./traffic-models.ts";
import { rollingParts, vehicleParts } from "./traffic-rig.ts";
import { loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import type { SceneLighting } from "./scene-frame.ts";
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

it("takes the face slope of a train in a hall from its own origin, where float steps stay fine", () => {
  // The slope a flat face shows between two pixels half a millimetre apart, `far` units from the origin its place counts from.
  const worst = (far: number) => Math.max(...Array.from({ length: 200 }, (_, i) => {
    const from = far + i * .0137, step = .0005 * MODEL_PER_METRE;
    return Math.abs((Math.fround(from + step) - Math.fround(from)) / step - 1);
  }));
  expect(worst(1200)).toBeGreaterThan(.1);
  expect(worst(4)).toBeLessThan(.002);
  pinQuality("high");
  const scene = new SceneMaterials(), { vertexShader, fragmentShader } = scene.surface("solid");
  expect(vertexShader).toContain("rigid?world-itemAtScale.xyz");
  // Only authored models take it: a live station board is lit as indoors too and must not change.
  expect(vertexShader).toMatch(/#ifdef AUTHORED_SURFACE\n {2}bool rigid=[^\n]+\n#else\n {2}const bool rigid=false;/);
  expect(fragmentShader).toContain("nearN=cross(dFdx(smoothNormal)*512.,dFdy(smoothNormal)*512.)");
  expect(fragmentShader).toContain("rawN=smoothLit<-.5 ? nearN : rawN");
  scene.dispose();
});

it("exports matched close and distant variants with seats inside the body", async () => {
  const keys = await readdir(new URL("./vehicles/", import.meta.url));
  const names = keys.filter(key => key.endsWith("-near.glb")).map(key => key.slice(0,-9));
  expect(names).toContain("cargo-bike");
  expect(names).toContain("gvb-15g");
  expect(names).toContain("sbahn-br481");
  for (const name of names) {
    await Promise.all(["near","far"].map(detail => loadVehicleFile(name + "-" + detail)));
    const road = ["touring","motorcycle","bakfiets-family","bakfiets-freight","cart","carriage","ox-wagon","ox-long","sedan","hatchback","compact-hatchback","kei","van","taxi","tall-taxi","cab-over","sloep",
      "sloep-wood","tour-boat","tour-boat-green","sailboat","bicycle","omafiets","racer-bike","cargo-bike","e-bike","moped","e-moped","ferry"];
    const part = { name, unit: 1, section: road.includes(name) || /-(ambulance|police)$/.test(name) ? "body" as const : "cab" as const };
    const close = vehicleAsset(part,true)!, far = vehicleAsset(part,false)!;
    expect(close.body.vertices.length,name).toBeGreaterThan(far.body.vertices.length);
    expect(close.body.surfaceData?.length,name).toBe(close.body.vertices.length / 6 * 4);
    for (const mesh of [close.body,far.body,close.glass]) if (mesh) {
      const indices = mesh.triangleIndices!;
      expect(indices.length%3,name).toBe(0);
      expect(indices.length,name).toBeGreaterThan(mesh.vertices.length/6);
      let highest = 0;
      for (const index of indices) highest = Math.max(highest,index);
      expect(highest,name).toBe(mesh.vertices.length/6-1);
    }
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
  const batches = draws.draw([first!,second!].map(item => ({ shape, surface: item.mesh.surfaceData!, triangleIndices: item.mesh.triangleIndices!, at: [0,0,0],
    scale: MODEL_PER_METRE, turn: [1,0], step: 0, ink: [1,1,1], deformation: null })));
  expect(batches).toHaveLength(1);
  expect(batches[0]!.instanceCount).toBe(2);
  expect(batches[0]!.getIndex()!.array).toBe(first!.mesh.triangleIndices);
  expect(batches[0]!.getIndex()!.count).toBeGreaterThan(3*shape.length/6);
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
  expect(Math.max(...pantograph.body.vertices.filter((_,index) => index%6 === 1))).toBeCloseTo(5.6,2);
});

it("uses the distant model at low quality and keeps open doors clear of the aisle", async () => {
  await Promise.all(["double-decker-bus-near","double-decker-bus-far"].map(loadVehicleFile));
  const camera = eyeCamera([0,2,10],0,.13,40,1280,800);
  const bus = (waiting: boolean) => vehicleFrame(trafficInstances([{
    id: "bus", mode: "bus", at: [0,0,0], vehicleModel: "double-decker-bus", stop: "Alex", waiting,
    passengers: ["ada","emma"], scale: 1/MODEL_PER_METRE,
  }]), camera)![0]!;
  pinQuality("low");
  const far = bus(true);
  expect(far.mesh.surfaceData).toBeUndefined();
  expect(far.canopy).toBeUndefined();
  expect(far.riders).toBeUndefined();
  pinQuality("high");
  const open = bus(true), closed = bus(false);
  expect(open.mesh.surfaceData).toBeDefined();
  expect(open.riders).toHaveLength(2);
  const inDoor = (item: typeof open) => {
    const vertices = item.mesh.vertices;
    for (let i=0; i<vertices.length; i+=6) {
      const x = vertices[i]!*item.scale, y = vertices[i+1]!*item.scale, z = vertices[i+2]!*item.scale;
      if (Math.abs(x-.1)<.45 && y>.4 && y<2 && z>1.28) return true;
    }
    return false;
  };
  expect(inDoor(closed)).toBe(true);
  expect(inDoor(open)).toBe(false);
});

it("draws the cargo bike as a carrier and two spoked wheel instances under its rider", async () => {
  pinQuality("high");
  await loadVehicleFile("cargo-bike-near");
  const traffic = trafficInstances([{ id: "ada", mode: "cycle", at: [0,0,0], vehicleModel: "cargo-bike", stride: 8 }]);
  const bike = vehicleFrame(traffic,eyeCamera([0,1,6],0,.1,40,1280,800))![0]!;
  expect(rollingParts(bike,80)).toHaveLength(3);
  expect(bike.mesh.surfaceData).toBeDefined();
  expect(bike.riders?.[0]?.id).toBe("ada");
  expect(bike.riderRig).toBeDefined();
});

it("shares shaded cabin riders at street scale and restores individual detail when followed", async () => {
  pinQuality("high");
  await loadVehicleFile("double-decker-bus-near");
  const camera = eyeCamera([0,2,53],0,0,40,1280,800);
  const passengers = ["maria","luis","peter","leonie"];
  const traffic = trafficInstances([{
    id: "bus", mode: "bus", at: [0,0,0], vehicleModel: "double-decker-bus", passengers, scale: 1/MODEL_PER_METRE,
  }]);
  const fleet = vehicleFrame(traffic,camera)!;
  const passengersOf = (selected?: string) => robotBodyFrame(camera,cityMesh(),null,fleet,24,selected).traffic!
    .filter(part => passengers.includes(part.id!));
  const riders = passengersOf();
  expect(riders.map(rider => rider.id)).toEqual(passengers);
  expect(new Set(riders.map(rider => rider.mesh)).size).toBe(1);
  expect(new Set(riders.map(rider => rider.palette)).size).toBeGreaterThan(1);
  expect(riders.every(rider => "cabin" in rider && rider.cabin)).toBe(true);
  expect(passengersOf("luis").filter(part => part.id==="luis").length).toBeGreaterThan(1);
});

it("keeps outdoor shadow casters when a batch is reused or shared with a cabin", () => {
  const draws = new BodyDraws();
  const shape = new Float32Array(18);
  const cast = (inside: boolean[]) => {
    draws.begin();
    const [geometry] = draws.draw(inside.map(cabin => ({
      shape, cabin, at: [0,0,0], scale: 1, turn: [1,0], step: 0, ink: [1,1,1], deformation: null,
    })));
    draws.end();
    return !geometry!.userData["cabin"];
  };
  expect(cast([true,true])).toBe(false);
  expect(cast([true,false])).toBe(true);
  expect(cast([false])).toBe(true);
  draws.dispose();
});

it("uses the service colour on both ends of each bar and on nearby surfaces", async () => {
  pinQuality("high");
  const camera = eyeCamera([0,2,9],0,.1,45,1280,800);
  const blue = [0x419aff,0x163872,2], green = [0x32ff85,0x12633b,1], red = [0xff3828,0x731a24,0];
  const fleets = {
    amsterdam:[blue,blue], berlin:[blue,blue], "buenos-aires":[green,blue], doral:[red,blue],
    evian:[blue,blue], florence:[blue,blue], "new-york":[red,red], paris:[blue,blue], tokyo:[red,red],
  };
  for (const [city,services] of Object.entries(fleets)) {
    for (const [index,service] of ["ambulance","police"].entries()) {
      const model = city+"-"+service, [on,off,channel] = services[index]!;
      await loadVehicleFile(model+"-near");
      const items = trafficInstances((["port","starboard",null] as const).map((flash,i) => ({
        id: "unit-"+i, mode:index ? "drive" : "van", at:[i-1,0,0], driver:"driver", riderCount:2,
        response: { model, siren:!!flash, flash },
      })));
      const night: SceneLighting = { gain:[1,1,1],glow:1 };
      const [left,right,idle] = vehicleFrame(items,camera,night)!;
      expect(left!.mesh).toBe(right!.mesh);
      expect(right!.mesh).toBe(idle!.mesh);
      expect(left!.palette!.slice(5,7),model).toEqual([on,off]);
      expect(right!.palette!.slice(5,7),model).toEqual([off,on]);
      expect(idle!.palette!.slice(5,7),model).toEqual([off,off]);
      expect(left!.riders).toHaveLength(2);
      expect(left!.canopy).toBeDefined();
      for (const slot of [0,8]) {
        expect(night.beacons![slot+3]).toBeGreaterThan(0);
        const rgb = night.beacons!.slice(slot+4,slot+7);
        expect(rgb.indexOf(Math.max(...rgb)),model).toBe(channel);
      }
      const calm: SceneLighting = { gain:[1,1,1],glow:1 }, day: SceneLighting = { gain:[1,1,1],glow:0 };
      vehicleFrame(items.slice(2),camera,calm);
      vehicleFrame(items,camera,day);
      expect(calm.beacons).toBeUndefined();
      expect(day.beacons).toBeUndefined();
    }
  }
});

it("mounts both child passengers inside the front box and keeps parcels on freight bikes", async () => {
  pinQuality("high");
  for (const streetVariant of ["bakfiets-family","bakfiets-freight","motorcycle","touring"] as const) {
    await loadVehicleFile(streetVariant + "-near");
    const bike = streetVariant.startsWith("bakfiets");
    const traffic = trafficInstances([{ id:"rider", mode:bike?"cycle":"drive", at:[0,0,0], streetVariant,
      vehicleModel:bike?"cargo-bike":streetVariant==="motorcycle"?"moped":"car", driver:"rider", stride:8 }]);
    const drawn = vehicleFrame(traffic,eyeCamera([0,1,6],0,.1,40,1280,800))![0]!;
    expect(drawn.mesh).toBe(vehicleAsset({name:streetVariant,section:"body",unit:MODEL_PER_METRE},true)!.body);
    expect(drawn.riders?.length).toBe(streetVariant === "bakfiets-family" ? 3 : 1);
    expect(rollingParts(drawn,80).length).toBe(streetVariant === "touring" ? 5 : 3);
    for (const child of drawn.riders!.slice(1)) {
      expect(child.at[0]).toBeCloseTo(.414 * MODEL_PER_METRE);
      expect(Math.abs(child.at[2]!)).toBeCloseTo(.14 * MODEL_PER_METRE);
      expect(child.posture).toBe("seated");
      expect(child.look?.look).toBe("person");
    }
  }
});

it("keeps the mounted cart axle inside both stepping-stone wheel slots", async () => {
  await loadVehicleFile("cart-near");
  const cart = vehicleAsset({ name: "cart", section: "body", unit: 1 }, true)!;
  const wheels = vehicleParts(cart.body)!.wheels;
  expect(wheels).toHaveLength(2);
  for (const { spec } of wheels) {
    expect(spec.x).toBeCloseTo(-.876, 3);
    expect(spec.y).toBeCloseTo(spec.radius, 3);
    expect(Math.abs(spec.z) - spec.depth / 2).toBeGreaterThan(.465);
    expect(Math.abs(spec.z) + spec.depth / 2).toBeLessThan(1.35 - .465);
  }
  const floor = cart.body.vertices.filter((_, i, points) => i % 6 === 1 && points[i - 1]! < -.1);
  expect(Math.min(...floor)).toBeGreaterThan(.35);
});

it("encloses low-floor bus wheels in cabin boxes and seats axle seats on top", async () => {
  for (const name of ["bus", "nyc-bus", "double-decker-bus", "at-bus", "at-minibus", "ratp-bus"] as const) {
    await loadVehicleFile(name + "-near");
    const asset = vehicleAsset({ name, section: "cab", unit: 1 }, true)!;
    const wheels = vehicleParts(asset.body)!.wheels;
    expect(wheels.length, name).toBeGreaterThanOrEqual(4);
    const verts = asset.body.vertices;
    for (const { spec } of wheels) {
      const sign = Math.sign(spec.z), innerWheel = Math.abs(spec.z) - spec.depth * .56;
      let covered = false;
      for (let i = 0; i < verts.length; i += 6) {
        const x = verts[i]!, y = verts[i + 1]!, z = verts[i + 2]!;
        if (Math.abs(x - spec.x) < .6 && y > 1.0 && y < 1.04 && z * sign > 0 && Math.abs(z) < innerWheel) {
          covered = true; break;
        }
      }
      expect(covered, `${name} axle ${spec.x}`).toBe(true);
    }
    const axles = [...new Set(wheels.map(({ spec }) => spec.x))];
    const lowerOverAxle = asset.seats.filter(([along, level]) => level < 1.5 && axles.some((a) => Math.abs(along - a) < .76));
    expect(lowerOverAxle.length, name).toBeGreaterThan(0);
    for (const [, level] of lowerOverAxle) expect(level, name).toBeGreaterThanOrEqual(1.1);
  }
});
