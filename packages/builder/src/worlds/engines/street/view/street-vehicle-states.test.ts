import { describe, expect, it } from "vitest";
import type { TrafficInstance } from "../../../shared/three/index.ts";
import { vehicleDisplay } from "../layout/vehicle-inspection.ts";
import { vehicleStates } from "./street-vehicle-states.ts";

const item = (fields: Partial<TrafficInstance>): TrafficInstance =>
  ({ id: "x", mode: "walk", at: [0, 0, 0], heading: 0, scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1], ...fields }) as unknown as TrafficInstance;

describe("vehicle states", () => {
  it("read only the vehicles among the traffic, and the panel counts them as before", () => {
    const walkers = Array.from({ length: 50 }, (_, i) => item({ id: "w" + i }));
    const car = item({ id: "car", mode: "drive", vehicleId: "car/1", driver: "ana", from: "home", to: "work" });
    const tram = item({ id: "tram", mode: "tram", vehicleId: "tram/1", service: "line-2", stopName: "Dam", passengers: ["bo"] });
    const states = [...vehicleStates([...walkers, car, tram])];
    expect(states.map((s) => s.mode)).toEqual(["drive", "tram"]);
    expect(states[0]).toEqual({ mode: "drive", vehicleId: "car/1", driver: "ana", from: "home", to: "work" });
    expect(states[1]).toMatchObject({ service: "line-2", stopName: "Dam", passengers: ["bo"] });
    const snapshot = vehicleDisplay({}).update(vehicleStates([...walkers, car, tram]));
    expect(snapshot).toMatchObject({ vehicles: 2, driving: 1, parked: 0, waiting: 0 });
  });
});
