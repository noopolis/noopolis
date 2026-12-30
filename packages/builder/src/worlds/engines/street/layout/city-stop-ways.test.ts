// The stop furniture of a whole city and the people who wait there stand beside its buses and trams, never in their way.
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, florenceSociety, parisSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "./city-map-data.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { STOP_MAX_BOARDING_REACH } from "./city-stop-clearance.ts";
import { resolveRealTransitStops, type RealTransitPlacement } from "./city-stop-real.ts";
import { inTheWay, unpackVehicles, STOP_VEHICLE_CLEARANCE, type PassingVehicle } from "./city-stop-vehicle.ts";
import { vehiclesPassingStops } from "./city-stop-ways.ts";
import { resolveCityTransit } from "./city-transit-hubs.ts";

/** The stops where a bus or a tram drives through the shelter, the sign or the waiting person. */
function drivenThrough(placement: RealTransitPlacement, vehicles: readonly PassingVehicle[]): string[] {
  return placement.stops.filter(({ mode, placement: { box, walkAt } }) => {
    if (mode !== "bus" && mode !== "tram") return false;
    const [x, z] = box.center, [fx, fz] = box.facing, points = [walkAt, box.center];
    for (const u of [-1, -.5, 0, .5, 1]) for (const v of [box.frontV, -box.backV])
      points.push([x + fx * v + fz * box.halfU * u, z + fz * v - fx * box.halfU * u]);
    return vehicles.some((vehicle) => points.some(([px, pz]) => inTheWay(vehicle, px, pz, -STOP_VEHICLE_CLEARANCE)));
  }).map(({ key }) => key);
}

const CITIES: readonly [string, () => Society, number][] = [["florence", florenceSociety, 10], ["amsterdam", amsterdamSociety, 3], ["berlin", berlinSociety, 3], ["paris", parisSociety, 1]];

describe("stops beside the buses and trams", () => {
  for (const [city, make, before] of CITIES) test(`${city}: no bus or tram drives through a shelter, a sign or a waiting person`, () => {
    const map = cityMap(city), network = resolveCityTransit(make());
    assert.ok(network);
    const vehicles = [...unpackVehicles(vehiclesPassingStops(map, network, RESIDENT_SCALE))];
    const now = resolveRealTransitStops(map, network, RESIDENT_SCALE), old = resolveRealTransitStops(map, network, RESIDENT_SCALE, true);
    assert.deepEqual(drivenThrough(now, vehicles), []);
    assert.equal(now.stops.length, old.stops.length, "every stop still has its place");
    for (const { key, placement: { center, ride } } of now.stops)
      assert.ok(Math.hypot(center[0] - ride[0], center[1] - ride[1]) <= STOP_MAX_BOARDING_REACH, `${key} is near its stop`);
    // Recordings of older builds keep the places they were made with.
    assert.ok(drivenThrough(old, vehicles).length >= before, `${city}: ${drivenThrough(old, vehicles).join(", ")}`);
  });
});
