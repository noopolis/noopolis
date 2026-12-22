import { afterEach, beforeAll, expect, it } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera } from "../layout/index.ts";
import { br481Destination } from "./br481-display.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { bindFleetPart, loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";
import { vehicleParts } from "./traffic-rig.ts";

const part = { name: "sbahn-br481", unit: 1, section: "cab" as const, doors: [] };
beforeAll(() => Promise.all(["near", "far"].map(detail => loadVehicleFile(part.name + "-" + detail))));
afterEach(() => pinQuality(null));

function points(mesh: CityMesh) {
  const v = mesh.vertices;
  return Array.from({ length: v.length / 6 }, (_, index) => {
    const i = index * 6;
    return { x: v[i]!, y: v[i+1]!, z: v[i+2]!, b: v[i+5]! };
  });
}

function cab(service: string, heading: number, tail = false, index = tail ? 7 : 0) {
  pinQuality("high");
  const mesh = bindFleetPart(cityMesh(), { ...part, tail });
  mesh.radius = 10;
  const camera = eyeCamera([0,2,10],0,0,45,1280,720);
  return vehicleFrame([{ mesh, at: [0,0,0], turn: [1,0], scale: 1, step: 0, ink: [1,1,1],
    fleet: { index, count: 8, pose: { service, heading } } }],camera)![0]!.mesh;
}

it("uses the mapped service and the direction of travel for each through destination", () => {
  const services = [
    ["line-s3","S3 Erkner","S3 Spandau"],
    ["line-s5","S5 Strausberg Nord","S5 Westkreuz"],
    ["line-s7","S7 Ahrensfelde","S7 Potsdam Hbf"],
    ["line-s9","S9 Flughafen BER","S9 Spandau"],
  ];
  for (const [service,east,west] of services) {
    expect(br481Destination({ service, heading: .3217 })).toBe(east);
    expect(br481Destination({ service, heading: -2.82 })).toBe(west);
    expect(br481Destination({ service })).toBeUndefined();
  }
});

it("mounts the service on both sides and the windscreen, keyed by line and direction", () => {
  const east = cab("line-s7",.32), west = cab("line-s7",Math.PI);
  expect(east).toBe(cab("line-s7",.15));
  expect(west).not.toBe(east);
  const letters = (mesh: CityMesh) => points(mesh).filter(p => p.b < -2.5 && p.y > 2.95 && p.y < 3.34);
  const lit = letters(east);
  expect(lit.length).toBeGreaterThan(100);
  expect(letters(west)).not.toEqual(lit);
  expect(letters(cab("line-s7",.32,true))).toEqual(lit);
  expect(letters(cab("unmapped",.32))).toEqual([]);
  const sides = [-1,1].map(side => lit.filter(p => p.z*side > 1.5));
  expect(sides[0]!.length).toBeGreaterThan(40);
  expect(sides[0]!.length * 3).toBe(lit.length);
  const linked = cab("line-s7",.32,false,4);
  expect(letters(linked)).toEqual([...sides[0]!,...sides[1]!]);
  expect(points(linked).some(p => p.b<0 && p.x>8)).toBe(false);
  for (const [i,p] of sides[0]!.entries()) {
    expect(p.x + sides[1]![i]!.x).toBeCloseTo(12,3);
  }
  expect(lit.filter(p => p.x > 8)).toHaveLength(sides[0]!.length);
  expect(east.surfaceData!.length).toBe(east.vertices.length/6*4);
});

it("keeps inset window glass, a clear vestibule, seals, step and all eight rail wheels", () => {
  const open = vehicleAsset(part,true)!, leaf = vehicleAsset({ ...part, section: "door" },true)!;
  const glass = points(open.glass!).filter(p => Math.abs(p.x)<5.35);
  expect(glass.length).toBeGreaterThan(50);
  expect(glass.every(p => Math.abs(p.z) > 1.48 && Math.abs(p.z) < 1.499)).toBe(true);
  expect(Math.max(...glass.map(p => p.y))-Math.min(...glass.map(p => p.y))).toBeGreaterThanOrEqual(1.05);
  expect(points(leaf.glass!).length).toBeGreaterThan(6);
  const body = points(open.body);
  expect(body.filter(p => Math.abs(Math.abs(p.x)-6)<.64 && p.y>1.01 && p.y<2.94 && Math.abs(p.z)>1.3)).toEqual([]);
  expect(body.some(p => Math.abs(p.x-6)<.66 && p.y<1.01 && Math.abs(p.z)>1.53)).toBe(true);
  expect(points(leaf.body).some(p => Math.abs(p.x)>.32 && p.z>.015)).toBe(true);
  const wheels = vehicleParts(open.body)!.wheels;
  expect(wheels).toHaveLength(8);
  expect(new Set(wheels.map(w => w.mesh)).size).toBe(1);
});

it("gives the driver's cab translucent glazing, visible interior and smooth reflection roughness", () => {
  const open = vehicleAsset(part, true)!;
  const cabWindscreen = points(open.glass!).filter(p => p.x > 8.2 && Math.abs(p.z) < 1.3);
  expect(cabWindscreen.length).toBeGreaterThan(20);
  const cabSideGlass = points(open.glass!).filter(p => p.x > 7.4 && p.x < 8.4 && Math.abs(p.z) > 1.44);
  expect(cabSideGlass.length).toBeGreaterThanOrEqual(8);
  const cabInterior = points(open.body).filter(p => p.x > 7.45 && p.x < 8.95 && p.y > 1.5 && p.y < 3.4 && Math.abs(p.z) < 1.35);
  expect(cabInterior.length).toBeGreaterThan(30);
  const glassSurf = open.glass!.surfaceData!;
  for (let i = 0; i < glassSurf.length; i += 4) {
    expect(glassSurf[i + 2]!).toBeGreaterThanOrEqual(0.32);
  }
  const bodySurf = open.body.surfaceData!;
  const bodyPts = points(open.body);
  for (let i = 0; i < bodyPts.length; i++) {
    if (bodyPts[i]!.x > 7.4 && bodyPts[i]!.y > 1.4 && bodyPts[i]!.b >= 0) {
      expect(bodySurf[i * 4 + 2]!).toBeGreaterThanOrEqual(0.30);
    }
  }
});

it("stays within the original eight-car triangle counts including glass, live type and wheels", () => {
  const triangles = (mesh?: CityMesh) => (mesh?.triangleIndices?.length ?? 0)/3;
  for (const near of [true,false]) {
    for (const service of ["line-s3","line-s5","line-s7","line-s9"]) for (const heading of [.32,-2.82]) {
      const train = Array.from({ length: 8 }, (_,index) => vehicleAsset({
        name: part.name, unit: 1, section: index%4 === 0 || index%4 === 3 ? "cab" : "middle", tail: index%4 === 3,
      },near,{ index, count: 8, pose: { service, heading } })!);
      const total = train.reduce((sum,{ body,glass }) => sum+triangles(body)+triangles(glass)
        + (vehicleParts(body)?.wheels ?? []).reduce((n,w) => n+triangles(w.mesh),0),0);
      expect(total,service).toBeLessThanOrEqual(near ? 58704 : 2680);
      if (near) {
        expect(train[0]!.glass).toBe(train[7]!.glass);
        expect(train[3]!.body).toBe(train[4]!.body);
        const meshes = new Set(train.flatMap(c => [c.body,c.glass]));
        expect(meshes.size).toBeLessThanOrEqual(6);
      }
    }
  }
});
