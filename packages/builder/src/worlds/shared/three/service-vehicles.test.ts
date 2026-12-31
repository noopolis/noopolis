import { stat } from "node:fs/promises";
import { afterEach, expect, it } from "vitest";
import { pinLook, pinQuality } from "../../core/index.ts";
import { eyeCamera, MODEL_PER_METRE, robotHardware } from "../layout/index.ts";
import { cityMesh, materialRgb } from "./city-mesh.ts";
import { trafficInstances } from "./traffic-models.ts";
import { vehicleParts } from "./traffic-rig.ts";
import { bindFleetPart, loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";

afterEach(() => {
  pinQuality(null);
  pinLook(null);
});

const models = ["berlin-police", "new-york-ambulance", "flatbed"] as const;
const levels = ["close", "near", "mid", "far"] as const;
const plates = { color: "#ffffff" } as const;

it.each(models)("keeps %s headlamp lenses neutral and cab windows tinted", async name => {
  pinLook("detailed");
  await loadVehicleFile("service/" + name + "-close");
  const asset = vehicleAsset({ name, section: "body", unit: 1, level: "close" }, true, undefined, plates)!;
  const glass = asset.glass!.vertices;
  const colors = new Set<string>();
  for (let i = 3; i < glass.length; i += 6) colors.add(glass.slice(i, i + 3).map(v => v.toFixed(2)).join(","));
  expect(colors).toEqual(new Set(["0.32,0.32,0.32", "0.09,0.14,0.18"]));
});

it.each(models)("keeps %s on its rig, with separate windows and rolling wheels only at street distance", async name => {
  pinLook("detailed");
  const part = { name, section: "body", unit: 1 } as const;
  const lengths = { "berlin-police": 4.65, "new-york-ambulance": 6.05, flatbed: 9 };
  const costs: number[] = [];
  for (const level of levels) {
    const near = level === "near" || level === "close";
    const key = "service/" + name + "-" + level;
    const { size } = await stat(new URL("./vehicles/" + key + ".glb", import.meta.url));
    expect(size).toBeLessThanOrEqual((level === "close" ? 700 : 300) * 1024);
    await loadVehicleFile(key);
    const asset = vehicleAsset({ ...part, level }, near, undefined, plates)!;
    const wheels = vehicleParts(asset.body)?.wheels ?? [];
    expect(wheels).toHaveLength(near ? name === "flatbed" ? 6 : 4 : 0);
    expect(Boolean(asset.glass)).toBe(near);
    expect(asset.seats).toHaveLength(near ? name === "berlin-police" ? 4 : 2 : 0);
    const xs = asset.body.vertices.filter((_,i) => i % 6 === 0);
    expect(Math.abs(Math.max(...xs) - Math.min(...xs) - lengths[name])).toBeLessThan(.12);
    expect(asset.body.vertices.every(Number.isFinite)).toBe(true);
    for (const { spec } of wheels) expect(spec.y).toBeCloseTo(spec.radius);
    for (const [, y, z, roof, floor] of asset.seats) {
      expect(roof! - y).toBeGreaterThan(.8);
      expect(y - floor!).toBeGreaterThan(.34);
      expect(Math.abs(z)).toBeLessThan(.6);
    }
    const front = wheels.at(-1)?.mesh;
    costs.push((asset.body.triangleIndices!.length + (front?.triangleIndices?.length ?? 0) * wheels.length) / 3);
  }
  expect(costs).toEqual([...costs].sort((a,b) => b-a));
});

it.each(models.slice(0, 2))("retains the two responders and switches %s at the street car distances", async name => {
  pinQuality("high");
  pinLook("detailed");
  const draw = trafficInstances([{ id: "unit", mode: name === "berlin-police" ? "drive" : "van", at: [0,0,0],
    driver: "driver", riderCount: 2, response: { model: name, siren: true, flash: "port" } }]);
  for (const [i,level] of levels.entries()) {
    await loadVehicleFile("service/" + name + "-" + level);
    const camera = eyeCamera([0,.7,[2,7,13,31][i]!],0,0,45,1280,800);
    const night = { gain: [1,1,1] as [number,number,number], glow: 1 };
    const [item] = vehicleFrame(draw, camera, night, plates)!;
    const asset = vehicleAsset({ name, section: "body", unit: MODEL_PER_METRE, level }, i < 2, undefined, plates, true)!;
    expect(item!.mesh === asset.body,level).toBe(true);
    expect(item!.palette![5]).toBe(name === "berlin-police" ? 0x419aff : 0xff3828);
    expect(item!.riders?.length ?? 0).toBe(i < 2 ? 2 : 0);
  }
});

it("keeps the recovery driver's seat and amber control on the rolling platform", async () => {
  pinQuality("high");
  pinLook("detailed");
  await loadVehicleFile("service/flatbed-close");
  const camera = eyeCamera([0,.7,2],0,0,45,1280,800);
  for (const amber of [false,true]) {
    const mesh = bindFleetPart(cityMesh(), { name: "flatbed", section: "body", unit: 1, amber });
    mesh.radius = 5;
    const item = { mesh, at: [0,0,0], turn: [1,0], scale: 1, ink: [1,1,1], step: 0, riders: [] };
    const [truck] = vehicleFrame([item], camera, undefined, plates)!;
    expect(truck!.mesh === mesh).toBe(false);
    expect(truck!.riders === item.riders).toBe(true);
    expect(truck!.palette![5]).toBe(amber ? 0xffae19 : 0x8c5621);
    expect(vehicleParts(truck!.mesh)!.wheels.map(w => w.spec.x)).toEqual([-3.45,-3.45,-2.43,-2.43,3.27,3.27]);
    for (const look of ["current", "pixel"] as const) {
      pinLook(look);
      expect(vehicleFrame([item], camera)![0] === item).toBe(true);
    }
    pinLook("detailed");
  }
});

it("grounds the response without substituting a civilian car, and clears contacts between frames", async () => {
  const { StreetDrivers } = await import("./street-car-drive.ts");
  pinQuality("high");
  pinLook("detailed");
  const cars = new StreetDrivers();
  const camera = eyeCamera([0,.7,2],0,0,45,1280,800);
  const items = trafficInstances([{ id: "unit", mode: "van", at: [0,0,0],
    response: { model: "new-york-ambulance", siren: true, flash: "port" } }]);
  expect(cars.take(items, "new-york", camera, () => true) === items).toBe(true);
  expect(cars.contacts).toEqual([expect.objectContaining({ length: 6.05, width: 2.28 })]);
  cars.take([], "new-york", camera, () => true);
  expect(cars.contacts).toHaveLength(0);
});

it.each(models)("loads fitted %s crew only with an open cab, with headlamps and tail light on the road", async name => {
  pinLook("detailed");
  pinQuality("high");
  const part = { name, section: "body", unit: MODEL_PER_METRE, level: "close" } as const;
  await loadVehicleFile("service/" + name + "-close");
  const asset = vehicleAsset(part, true, undefined, plates, true)!;
  expect(asset.crew).toHaveLength(2);
  for (const [i, mesh] of asset.crew!.entries()) {
    const [, height, , ceiling, floor] = asset.seats[i]!;
    const up = mesh.vertices.filter((_, n) => n % 6 === 1);
    expect(height + Math.max(...up)).toBeLessThan(ceiling!);
    expect(height + Math.min(...up)).toBeGreaterThan(floor! - .02);
    expect(mesh.triangleIndices!.length).toBeGreaterThan(3000);
    if (name === "berlin-police") {
      // Neither officer wears a high visibility hard hat.
      const crown = Math.max(...up);
      const hat = up.filter((y, n) => y > crown - .065 && mesh.vertices[n * 6 + 3]! > .62
        && mesh.vertices[n * 6 + 4]! > .62 && mesh.vertices[n * 6 + 5]! > .62);
      expect(hat.length).toBeLessThan(8);
      // Sample the jacket over the chest. The driver's exposed hands are at the same height.
      const jackets = up.flatMap((y, n) => y > .22 && y < .41 && Math.abs(mesh.vertices[n*6+2]!) < .13 && mesh.vertices[n*6]! < .14
        ? [mesh.vertices[n*6+5]! - mesh.vertices[n*6+3]!] : []);
      expect(jackets.length).toBeGreaterThan(40);
      expect(jackets.sort((a,b) => a - b)[Math.floor(jackets.length / 2)]).toBeGreaterThan(.04);
    }
  }
  const traffic = trafficInstances([{ id: "unit", mode: name === "berlin-police" ? "drive" : "van", at: [0,0,0],
    driver: "driver", riderCount: 2, response: { model: name, siren: true, flash: "port" } }]);
  if (name === "flatbed") {
    const carrier = bindFleetPart(cityMesh(), { ...part, amber: true });
    carrier.radius = 5;
    traffic[0] = { ...traffic[0]!, mesh: carrier };
  }
  const lighting: import("./scene-frame.ts").SceneLighting = { gain: [1,1,1], glow: 1 };
  const [draw] = vehicleFrame(traffic, eyeCamera([0,.7,2],0,0,45,1280,800), lighting, plates)!;
  expect(lighting.glows?.map(g => g.kind)).toEqual(["head", "tail"]);
  expect(lighting.glows![0]!.to).toBeCloseTo((name === "berlin-police" ? 2.325 : name === "flatbed" ? 4.5 : 3.025) * MODEL_PER_METRE);
  if (name !== "flatbed") {
    expect(lighting.beacons?.[7]).toBe(1);
    expect(draw!.riders?.every(r => r.fitted)).toBe(true);
  }
  const vertices = asset.body.vertices;
  expect(vertices.some((v,i) => i % 6 === 5 && v === -3.72 && vertices[i-5]! > 1.5 * MODEL_PER_METRE)).toBe(true);
  expect(vertices.some((v,i) => i % 6 === 4 && v === -1 && vertices[i-1] === 1 && vertices[i-4]! < -1.5 * MODEL_PER_METRE)).toBe(true);
});

it.each(["new-york-ambulance", "flatbed"])("seats both %s light bar mounts on the curved van roof", async name => {
  pinLook("detailed");
  await loadVehicleFile("service/" + name + "-close");
  const asset = vehicleAsset({ name, section: "body", unit: 1, level: "close" }, true)!;
  const scale = name === "flatbed" ? 1.10 : 1.08;
  const axle = name === "flatbed" ? 3.27 : 2.054;
  const v = asset.body.vertices;
  for (const sign of [-1, 1]) {
    const feet = [];
    for (let i = 0; i < v.length; i += 6) {
      // The forward edge of each black foot reaches the sloping roof below the bar.
      const station = (v[i]! - axle) / scale + 1.748;
      if (station > .88 && station < .96 && v[i+2]! * sign > .38 && v[i+2]! * sign < .54
        && v[i+1]! / scale > 2.15 && v[i+3]! < .22 && v[i+4]! > 0) feet.push(v[i+1]! / scale);
    }
    expect(Math.min(...feet)).toBeLessThan(2.222);
    expect(Math.max(...feet)).toBeGreaterThan(2.31);
  }
});

it.each(["close", "near"] as const)("keeps the %s patrol stripe free of silver ticks", async level => {
  pinLook("detailed");
  await loadVehicleFile("service/berlin-police-" + level);
  const v = vehicleAsset({ name: "berlin-police", section: "body", unit: 1, level }, true)!.body.vertices;
  const silver = materialRgb("#bdc3c6");
  let body = 0, ticks = 0;
  for (let i = 0; i < v.length; i += 6) {
    if (Math.abs(v[i+2]!) < .84 || Math.abs(v[i]!) > 1.85 || !silver.every((c,k) => v[i+3+k] === c)) continue;
    body++;
    if (v[i+1]! > .603 && v[i+1]! < .977) ticks++;
  }
  expect(body).toBeGreaterThan(50);
  expect(ticks).toBe(0);
});

it("leaves the recovery driver outside while sweeping and keeps the passenger on the right", async () => {
  pinLook("detailed");
  pinQuality("high");
  await loadVehicleFile("service/flatbed-close");
  const camera = eyeCamera([0,.7,2],0,0,45,1280,800);
  const mesh = bindFleetPart(cityMesh(), { name: "flatbed", section: "body", unit: 1, amber: true, sweeping: true });
  mesh.radius = 5;
  const passenger = { id: "guest", hardware: robotHardware("guest"), posture: "seated" as const, fallbackMesh: cityMesh(),
    at: [0,0,0], scale: 1, ink: [1,1,1] };
  const [draw] = vehicleFrame([{ mesh, turn: [1,0], scale: 1, step: 0, ink: [1,1,1], at: [0,0,0], riders: [passenger] }], camera, undefined, plates)!;
  expect(draw!.riders).toHaveLength(1);
  expect(draw!.riders![0]).toMatchObject({ id: "guest", fitted: true });
  expect(draw!.riders![0]!.at[2]).toBeGreaterThan(0);
});
