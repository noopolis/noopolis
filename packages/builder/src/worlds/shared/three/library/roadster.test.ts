import { expect, it } from "vitest";
import { MODEL_PER_METRE as unit, RigKind } from "../../layout/index.ts";
import type { BodyTraffic } from "../body-parts.ts";
import { vehicleParts } from "../traffic-rig.ts";
import { loadVehicleFile, vehicleAsset } from "../vehicle-assets.ts";
import type { Figure } from "./frame.ts";
import { pedals, requestRoadster, waitingForBike } from "./pedals.ts";

it("keeps the painted frame beyond eight metres, then turns the near cranks under level pedals", async () => {
  await loadVehicleFile("omafiets-near");
  const mesh = vehicleAsset({ name: "omafiets", unit, section: "body" }, true)!.body;
  function draw(distance: number, step = 0, glow = 0, low = false) {
    const rider: Figure = { id: "cycle.34", unit, act: low ? "ridelow" : "ride", stride: unit * 4.6 * step / 12,
      x: low ? -.13 : -.2, y: (low ? .658 : .74) - .45 * unit, z: 0, ahead: 1, across: 0, room: 0 };
    const bike: BodyTraffic = { at: [0, 0, 0], mesh, scale: 1, turn: [1, 0], ink: [], step: 0 }, parts: BodyTraffic[] = [];
    pedals(bike, rider, parts, [distance * unit, 0, 0], glow);
    return { bike, parts, rider };
  }
  const far = draw(8.1);
  expect(waitingForBike()).toBe(false);
  expect(draw(7.9).bike.mesh).toBe(far.bike.mesh);
  expect(waitingForBike()).toBe(true);
  await requestRoadster();
  expect(waitingForBike()).toBe(false);
  for (const low of [false, true]) for (let step = 0; step < 12; step++) {
    const { bike, parts, rider } = draw(4, step, 0, low);
    expect(bike.mesh).not.toBe(far.bike.mesh);
    expect(bike.ink).toEqual(far.bike.ink);
    const wheels = vehicleParts(bike.mesh!)!.wheels;
    expect(wheels).toHaveLength(2);
    for (const wheel of wheels) expect(wheel.spec.y).toBeCloseTo(wheel.spec.radius, 3);
    const [arms, left, right] = parts.slice(-3);
    expect(arms!.rig![2]).toBe(RigKind.wheel);
    expect(arms!.mesh!.triangleIndices!.length).toBeGreaterThan(300);
    expect(arms!.at[0]).toBeCloseTo(rider.x + .159 * unit, 4);
    for (const [part, sign] of [[left!, 1], [right!, -1]] as const) {
      expect(part.rig![2]).toBe(RigKind.body);
      expect(part.at[0]! / unit).toBeCloseTo(rider.x / unit + .159 + sign * .17 * Math.sin(step * Math.PI / 6), 4);
      expect(part.at[1]! / unit).toBeCloseTo(.32 + sign * .17 * Math.cos(step * Math.PI / 6), 4);
      const points = part.mesh!.vertices.filter((_, i) => i % 6 === 2);
      expect((Math.min(...points) + Math.max(...points)) / 2).toBeCloseTo(0, 2);
    }
  }
  expect(draw(4, 0, 1).parts.length).toBe(draw(4).parts.length + 1);
  expect(draw(9, 0, 1).bike.mesh).toBe(far.bike.mesh);
});
