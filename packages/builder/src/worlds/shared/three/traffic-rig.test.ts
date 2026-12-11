import { describe, expect, it } from "vitest";
import { cityCar } from "./city-road-vehicles.ts";
import { finishTintedMesh } from "./robot-body-geometry.ts";
import { riggedModel, rollingParts, trafficRig, vehicleParts } from "./traffic-rig.ts";
import { RigKind, wheelAngle, type Point, type VehicleRig } from "../layout/index.ts";

const car = riggedModel((m) => cityCar(m, "#c04050", undefined, false), (m) => finishTintedMesh(m, 1.5));
const rig: VehicleRig = [-.01, 0, RigKind.body, 0, .21];
const item = { mesh: car, at: [10, 0, 5] as Point, scale: 2, turn: [0, 1], rig, travel: 3, id: "car" };

describe("traffic rig", () => {
  it("draws a far car whole and a near one as its body and four turning wheels", () => {
    // The wheels are .44 model units across (0.31 m radius), .88 world units at scale 2: 7 pixels at 8 pixels per unit.
    expect(rollingParts(item, 7)).toEqual([item]);
    const parts = rollingParts(item, 9);
    expect(parts).toHaveLength(5);
    expect(parts[0]!.mesh).not.toBe(car);
    expect(parts[0]!.mesh.faces.length).toBeLessThan(car.faces.length);
    for (const [k, wheel] of vehicleParts(car)!.wheels.entries()) {
      const part = parts[k + 1]!, { x, y, z, radius } = wheel.spec;
      // Turned a quarter, the model's +x runs along the world's +z.
      expect(part.at[0]).toBeCloseTo(10 - z * 2, 9);
      expect(part.at[1]).toBeCloseTo(y * 2, 9);
      expect(part.at[2]).toBeCloseTo(5 + x * 2, 9);
      expect(part.rig).toEqual([0, 0, RigKind.wheel, wheelAngle(3, radius * 2), 0]);
      expect(part.id).toBe("car/wheel");
    }
  });

  it("keeps a car with no motion whole", () => {
    expect(rollingParts({ ...item, travel: undefined }, 40)).toHaveLength(1);
  });

  it("shares one wheel model between equal wheels", () => {
    expect(new Set(vehicleParts(car)!.wheels.map((w) => w.mesh)).size).toBe(1);
  });

  it("rolls a vehicle known only by its stride at a steady pace", () => {
    expect(trafficRig("drive", undefined, { stride: 7, moving: true }, 1)).toEqual({ rig: [0, -0, RigKind.body, 0, .21], travel: 7 });
    const ride = trafficRig("cycle", undefined, { stride: 7, moving: true }, 1, .5);
    expect(ride.riderRig?.[2]).toBe(RigKind.rider);
    expect(trafficRig("tram", undefined, {}, 1)).toEqual({});
  });
});
