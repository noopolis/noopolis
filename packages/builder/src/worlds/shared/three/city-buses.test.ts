import { describe, expect, it } from "vitest";
import type { RoadVehicleStyle } from "@noopolis/model";
import { PERSON_HEIGHT_M, PERSON_MODEL_HEIGHT } from "../layout/index.ts";
import { cityMesh, type CityMesh } from "./city-mesh.ts";
import { busSeatPlaces, cityBus } from "./city-buses.ts";
import { DEFAULT_ROAD_VEHICLE_STYLE } from "./city-road-vehicles.ts";
import { trafficInstances } from "./traffic-models.ts";
import { vehicleSeats } from "./vehicle-interiors.ts";

const size = (mesh: CityMesh): [number, number, number] => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const face of mesh.faces) for (const p of face.points) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i]!, p[i]!); hi[i] = Math.max(hi[i]!, p[i]!); }
  return [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!];
};
const styled = (form: "low-floor" | "colectivo"): RoadVehicleStyle =>
  ({ ...DEFAULT_ROAD_VEHICLE_STYLE, bus: { form, palette: ["#d23b2f"], band: "#f3f1ea", skirt: "#2a2d31" } });
// Metres as the drawn people measure them.
const metres = (units: number): number => units / PERSON_MODEL_HEIGHT * PERSON_HEIGHT_M;

describe("city buses", () => {
  for (const form of ["low-floor", "colectivo"] as const) {
    it(`draw a ${form} bus 12 m long, 2.55 m wide and about 3 m tall beside the people`, () => {
      const m = cityMesh();
      cityBus(m, styled(form));
      const [length, height, width] = size(m);
      // Mirrors and couplings stand a little proud of the body.
      expect(Math.abs(metres(length) - 12)).toBeLessThan(.7);
      expect(Math.abs(metres(width) - 2.55)).toBeLessThan(.5);
      expect(Math.abs(metres(height) - 3.05)).toBeLessThan(.2);
    });
  }

  it("seat riders at a person's size, on a high floor in a colectivo", () => {
    const low = vehicleSeats("bus", styled("low-floor"))!, high = vehicleSeats("bus", styled("colectivo"))!;
    expect(low.every((seat) => seat.scale === 1)).toBe(true);
    expect(high[0]!.y - low[0]!.y).toBeGreaterThan(.4);
    expect(busSeatPlaces(styled("low-floor"))).toHaveLength(24);
  });

  it("are drawn full size and in the city's colours only where the city styles its buses", () => {
    const pose = { id: "bus-2/1", mode: "bus", at: [0, 0, 0] as [number, number, number], heading: 0 };
    const [city] = trafficInstances([pose], "modern", {}, styled("colectivo"));
    const [grid] = trafficInstances([pose], "modern", {});
    expect(city && grid).toBeTruthy();
    expect(size(city!.mesh)[0]).toBeGreaterThan(size(grid!.mesh)[0] * 1.8);
    expect(city!.ink).toEqual([0xd2 / 255, 0x3b / 255, 0x2f / 255].map((c) => expect.closeTo(c, 2)));
  });
});
