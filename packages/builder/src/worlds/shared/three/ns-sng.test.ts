import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { pinLook, pinQuality } from "../../core/index.ts";
import { eyeCamera } from "../layout/index.ts";
import { nsSngDestination } from "./br481-display.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { bindFleetPart, loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";
import { vehicleParts } from "./traffic-rig.ts";

// The look picks the sculpted model for the plain "ns-sng" train.
const part = { name: "ns-sng", unit: 1, section: "cab" as const, doors: [] };
beforeAll(() => Promise.all(["ns-sng", "ns-sng-detailed"].flatMap(name => ["near", "far"].map(detail => loadVehicleFile(name + "-" + detail)))));
beforeEach(() => pinLook("detailed"));
afterEach(() => { pinQuality(null); pinLook(null); });

function points(mesh: CityMesh) {
  const v = mesh.vertices;
  return Array.from({ length: v.length / 6 }, (_, index) => {
    const i = index * 6;
    return { x: v[i]!, y: v[i + 1]!, z: v[i + 2]!, r: v[i + 3]!, g: v[i + 4]!, b: v[i + 5]! };
  });
}

function cab(service: string, heading: number, tail = false, index = tail ? 3 : 0) {
  pinQuality("high");
  const mesh = bindFleetPart(cityMesh(), { ...part, tail });
  mesh.radius = 12;
  const camera = eyeCamera([0, 2, 12], 0, 0, 45, 1280, 720);
  return vehicleFrame([{ mesh, at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, ink: [1, 1, 1],
    fleet: { index, count: 4, pose: { service, heading } } }], camera)![0]!.mesh;
}

it("resolves Amsterdam rail service destinations by service and travel direction", () => {
  const services = [
    ["line-sprinter-zaandam", "Amsterdam Centraal", "Zaandam"],
    ["line-ic-direct", "Amsterdam Centraal", "Rotterdam Centraal"],
    ["line-ic-schiphol", "Amsterdam Centraal", "Schiphol Airport"],
  ];
  for (const [service, east, west] of services) {
    expect(nsSngDestination({ service, heading: 0.2 })).toBe(east);
    expect(nsSngDestination({ service, heading: Math.PI })).toBe(west);
    expect(nsSngDestination({ service })).toBeUndefined();
  }
});

it("sculpts a rounded aerodynamic bow nose inside track clearance with sloped smoked windscreen", () => {
  const open = vehicleAsset(part, true)!;
  const body = points(open.body);
  // Bounding box stays strictly inside 3.2 m x 4.6 m clearance and exact 21.68 m cab half-length.
  const xs = body.map(p => p.x), ys = body.map(p => p.y), zs = body.map(p => p.z);
  expect(Math.max(...xs)).toBeLessThanOrEqual(10.86);
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(-10.86);
  expect(Math.max(...ys)).toBeLessThanOrEqual(4.36);
  expect(Math.max(...zs.map(Math.abs))).toBeLessThanOrEqual(1.58);

  // Rounded bow protrudes noticeably forward at center compared to outer side corners (fails on a flat box front).
  const noseSlice = body.filter(p => p.x > 9.5 && p.y > 1.0 && p.y < 1.9);
  const centerFront = Math.max(...noseSlice.filter(p => Math.abs(p.z) < 0.35).map(p => p.x));
  const cornerFront = Math.max(...noseSlice.filter(p => Math.abs(p.z) > 1.25).map(p => p.x));
  expect(centerFront - cornerFront).toBeGreaterThanOrEqual(0.25);

  // Sloped windscreen glass rakes backward from bottom to top with visible shadowed cab interior.
  const screen = points(open.glass!).filter(p => p.x > 9.2 && Math.abs(p.z) < 1.15);
  expect(screen.length).toBeGreaterThan(20);
  const lowX = Math.max(...screen.filter(p => p.y < 2.3).map(p => p.x));
  const highX = Math.max(...screen.filter(p => p.y > 3.1).map(p => p.x));
  expect(lowX - highX).toBeGreaterThanOrEqual(0.35);

  const interior = body.filter(p => p.x > 8.85 && p.x < 10.2 && p.y > 1.5 && p.y < 3.4 && Math.abs(p.z) < 1.25);
  expect(interior.length).toBeGreaterThan(30);
});

it("cuts the livery of the nose where the real train has it, over an open well for the coupler", () => {
  const body = points(vehicleAsset(part, true)!.body), tip = Math.max(...body.map(p => p.x));
  const yellow = (p: { r: number; b: number }) => p.r > p.b + 0.4, blue = (p: { r: number; b: number }) => p.b > p.r + 0.2;
  const white = (p: { r: number; g: number; b: number }) => Math.min(p.r, p.g, p.b) > 0.6;
  const front = (low: number, high: number) => body.filter(p => p.x > tip - 0.3 && Math.abs(p.z) < 0.5 && p.y > low && p.y < high);
  expect(front(1.62, 2.05).some(yellow)).toBe(true);
  expect(front(1.42, 1.60).some(white)).toBe(true);
  expect(front(1.42, 2.05).some(blue)).toBe(false);
  // The blue of the side ends in a point behind the headlamp, and the yellow runs up beside the windscreen to the roof.
  const side = body.filter(p => Math.abs(p.z) > 1.2 && p.x > tip - 2.3);
  const wedge = side.filter(blue);
  expect(tip - Math.max(...wedge.map(p => p.x))).toBeCloseTo(1.43, 1);
  expect(side.filter(p => yellow(p) && p.y > 3.4).length).toBeGreaterThan(20);
  // The well lies more than half a metre deep behind the apron, and nothing stands out past the tip.
  expect(body.some(p => p.x < tip - 0.7 && p.x > tip - 0.9 && Math.abs(p.z) < 0.6 && p.y > 0.7 && p.y < 1.3)).toBe(true);
  expect(front(0.8, 1.3).filter(p => p.r < 0.15 && p.b < 0.15).length).toBeGreaterThan(0);
});

it("mounts live amber destinations on windscreen and both sides, keyed by line and direction", () => {
  const east = cab("line-sprinter-zaandam", 0.2), west = cab("line-sprinter-zaandam", Math.PI);
  expect(east).toBe(cab("line-sprinter-zaandam", 0.05));
  expect(west).not.toBe(east);
  const letters = (mesh: CityMesh) => points(mesh).filter(p => p.b < -2.5 && p.y > 2.9 && p.y < 3.35);
  const lit = letters(east);
  expect(lit.length).toBeGreaterThan(100);
  expect(letters(west)).not.toEqual(lit);
  expect(letters(cab("line-sprinter-zaandam", 0.2, true))).toEqual(lit);
  expect(letters(cab("unmapped", 0.2))).toEqual([]);
  const sides = [-1, 1].map(side => lit.filter(p => p.z * side > 1.44));
  expect(sides[0]!.length).toBeGreaterThan(40);
  expect(sides[0]!.length * 3).toBe(lit.length);
  expect(lit.filter(p => p.x > 9.3)).toHaveLength(sides[0]!.length);
  expect(east.surfaceData!.length).toBe(east.vertices.length / 6 * 4);
});

it("keeps yellow sliding doors, smooth glass roughness, four rail wheels on cab and lean triangle budgets", () => {
  const open = vehicleAsset(part, true)!, leaf = vehicleAsset({ ...part, section: "door" }, true)!;
  expect(points(leaf.glass!).length).toBeGreaterThanOrEqual(4);
  const leafBody = points(leaf.body);
  expect(leafBody.some(p => p.r > p.b + 0.4 && p.g > p.b + 0.2)).toBe(true);
  expect(leafBody.some(p => p.b > p.r + 0.2)).toBe(false);
  const glassSurf = open.glass!.surfaceData!;
  for (let i = 0; i < glassSurf.length; i += 4) {
    expect(glassSurf[i + 2]!).toBeGreaterThanOrEqual(0.32);
  }
  const wheels = vehicleParts(open.body)!.wheels;
  expect(wheels).toHaveLength(4);
  expect(new Set(wheels.map(w => w.mesh)).size).toBe(1);

  const triangles = (mesh?: CityMesh) => (mesh?.triangleIndices?.length ?? 0) / 3;
  for (const near of [true, false]) {
    const train = Array.from({ length: 4 }, (_, index) => vehicleAsset({
      name: part.name, unit: 1, section: index === 0 || index === 3 ? "cab" : "middle", tail: index === 3,
    }, near, { index, count: 4, pose: { service: "line-sprinter-zaandam", heading: 0.2 } })!);
    const total = train.reduce((sum, { body, glass }) => sum + triangles(body) + triangles(glass)
      + (vehicleParts(body)?.wheels ?? []).reduce((n, w) => n + triangles(w.mesh), 0), 0);
    expect(total).toBeLessThanOrEqual(near ? 42000 : 3200);
  }
});

it("keeps the plain Sprinter in the Default and Pixel looks, with the same seats and doors", () => {
  const detailed = vehicleAsset(part, true)!;
  pinLook("current");
  const plain = vehicleAsset(part, true)!;
  expect(plain.body).not.toBe(detailed.body);
  expect(vehicleAsset(part, true, { index: 0, count: 4, pose: { service: "line-sprinter-zaandam", heading: 0.2 } })).toBe(plain);
  expect([detailed.seats, detailed.doors, detailed.doorWidth, detailed.floor]).toEqual([plain.seats, plain.doors, plain.doorWidth, plain.floor]);
  pinLook("pixel");
  expect(vehicleAsset(part, true)).toBe(plain);
});
