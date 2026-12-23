import { CITY_UNIT } from "@noopolis/model";
import { afterEach, beforeAll, expect, it } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera } from "../layout/index.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { vehicleParts } from "./traffic-rig.ts";
import { bindFleetPart, loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";

const car = (section: "cab" | "middle", open = true) => ({ name: "ratp-line6", unit: 1, section, ...(open && { doors: [] }) });
afterEach(() => { pinQuality(null); });
beforeAll(() => Promise.all(["near", "far"].map((detail) => loadVehicleFile("ratp-line6-" + detail))));

function points(mesh: CityMesh) {
  const v = mesh.vertices;
  return Array.from({ length: v.length / 6 }, (_, i) => ({ x: v[i * 6]!, y: v[i * 6 + 1]!, z: v[i * 6 + 2]!, b: v[i * 6 + 5]! }));
}

it("fills the 2.44 m gauge of the line with three doors a side, over a floor level with the platform", () => {
  for (const section of ["cab", "middle"] as const) {
    const { body, doors, floor } = vehicleAsset(car(section), true)!, all = points(body);
    expect(doors).toEqual([-4.4, 0, 4.4]);
    expect(floor).toBe(0.82);
    expect(Math.max(...all.map((p) => Math.abs(p.z)))).toBeLessThan(1.28);
    expect(Math.max(...all.map((p) => Math.abs(p.x)))).toBeLessThanOrEqual(7.68);
  }
});

it("keeps every wheel under the floor, out of the open doors", () => {
  for (const section of ["cab", "middle"] as const) {
    const { body, floor } = vehicleAsset(car(section), true)!, { wheels } = vehicleParts(body)!;
    expect(wheels).toHaveLength(8);
    for (const { spec } of wheels) expect(spec.y + spec.radius).toBeLessThan(floor!);
  }
});

it("has saloon lamps and windows that light up after dusk", () => {
  const near = vehicleAsset(car("middle"), true)!, far = vehicleAsset(car("middle"), false)!;
  // Below -3 a part glows in its own colour, between -2 and -1 it turns to lamplight.
  const ceiling = points(near.body).filter((p) => p.y > 3 && p.y < 3.16 && Math.abs(p.z) < 1.1);
  expect(ceiling.filter((p) => p.b < -3).length).toBeGreaterThan(8);
  expect(points(far.body).filter((p) => p.b <= -1 && p.b >= -2).length).toBeGreaterThan(16);
  expect(near.glass!.vertices.length).toBeGreaterThan(0);
});

it("lights its riders by the saloon lamps after dusk only", () => {
  pinQuality("high");
  const raw = cityMesh(), unit = 1 / CITY_UNIT, light = { gain: [1, 1, 1] as [number, number, number] };
  raw.radius = 10;
  const item = { mesh: bindFleetPart(raw, { name: "ratp-line6", section: "middle", unit: 1 }), model: "train", at: [0, 0, 0], heading: 0, turn: [1, 0],
    scale: unit, step: 0, ink: [1, 1, 1], fleet: { index: 0, count: 1, pose: { mode: "rail", railSeats: ["ana", "ben"] } } };
  const ride = (glow: number) => vehicleFrame([item], eyeCamera([0, 2 * unit, 16 * unit], 0, .05, 50, 1280, 720), { ...light, glow })![0]!.riders!;
  expect(ride(0)).toHaveLength(2);
  expect(ride(0).every((rider) => !rider.roomLight)).toBe(true);
  expect(ride(0.5).every((rider) => rider.roomLight === 4)).toBe(true);
});

it("keeps the close model on a car the eye stands beside, also with its middle behind the eye", () => {
  pinQuality("high");
  const raw = cityMesh(), unit = 1 / CITY_UNIT, near = vehicleAsset(car("middle", false), true)!, far = vehicleAsset(car("middle", false), false)!;
  raw.radius = 10;
  const item = { mesh: bindFleetPart(raw, { name: "ratp-line6", section: "middle", unit: 1 }), model: "train", at: [0, 0, 0], heading: 0, turn: [0, 1],
    scale: unit, step: 0, ink: [1, 1, 1] };
  const seen = (metres: number) => vehicleFrame([item], eyeCamera([2 * unit, 2 * unit, metres * unit], 0, .05, 50, 1280, 720))![0]!.mesh;
  expect(near.body).not.toBe(far.body);
  expect(seen(6)).toBe(near.body);
  expect(seen(-3)).toBe(near.body);
});

it("has flat cab sides and corners, with no edge across them in low light", () => {
  for (const near of [true, false]) {
    const { body } = vehicleAsset(car("cab"), near)!, corners = points(body), all = [...body.triangleIndices!].map((i) => corners[i]!);
    const faces = new Map<string, { n: number[]; area: number }[]>();
    for (let i = 0; i + 2 < all.length; i += 3) {
      const three = [all[i]!, all[i + 1]!, all[i + 2]!] as const, [a, b, c] = three, low = Math.min(...three.map((p) => p.y)), high = Math.max(...three.map((p) => p.y));
      // The outer skin from the skirt to the roof.
      if (Math.min(...three.map((p) => p.x)) < 5.16 || low < 0.75 || high > 3.22 || Math.min(...three.map((p) => Math.abs(p.z))) < 0.85) continue;
      const u = [b.x - a.x, b.y - a.y, b.z - a.z] as const, v = [c.x - a.x, c.y - a.y, c.z - a.z] as const;
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], area = Math.hypot(...n) / 2;
      const unit = n.map((k) => k / area / 2 * Math.sign(n[2]! * a.z)), side = Math.abs(unit[2]!) > 0.95;
      // Smaller parts lie inside; the corners lean back with the face only beside the windscreen.
      if (area < 0.06 || Math.abs(unit[2]!) < 0.3 || !side && (low < 1.7 || high > 3.02)) continue;
      const key = `${a.z > 0 ? "left" : "right"} ${side ? "side" : "corner"}`;
      faces.set(key, [...faces.get(key) ?? [], { n: unit, area }]);
    }
    expect([...faces.keys()].sort()).toEqual(["left corner", "left side", "right corner", "right side"]);
    for (const [key, parts] of faces) {
      const flat = parts.reduce((most, part) => part.area > most.area ? part : most).n;
      expect(Math.max(...parts.map(({ n }) => Math.acos(Math.min(1, n.reduce((sum, k, i) => sum + k * flat[i]!, 0))) * 180 / Math.PI)), key).toBeLessThan(1);
    }
  }
});
