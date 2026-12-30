// The stop furniture of a whole city and the people who wait there stand beside its buses and trams, never in their way.
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { CITY_UNIT, type Society } from "@noopolis/model";
import { citySolids } from "../../../shared/layout/index.ts";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { amsterdamSociety, berlinSociety, florenceSociety, parisSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "./city-map-data.ts";
import { RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";
import { stopClearanceIndex, STOP_MAX_BOARDING_REACH } from "./city-stop-clearance.ts";
import { resolveRealTransitStops, type RealTransitPlacement } from "./city-stop-real.ts";
import { inTheWay, unpackVehicles, STOP_VEHICLE_CLEARANCE, type PassingVehicle } from "./city-stop-vehicle.ts";
import { vehiclesPassingStops } from "./city-stop-ways.ts";
import { resolveCityTransit } from "./city-transit-hubs.ts";
import { furnishPlacedStop } from "./street-transit-furniture.ts";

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
const BAKED_CITIES = ["amsterdam", "amsterdam-ndsm", "berlin", "berlin-zehlendorf", "buenos-aires-almagro", "florence", "new-york", "paris", "tokyo"] as const;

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

  test("florence: where the buses fill the street the sign hangs on a house wall at the stop, clear of the buses", () => {
    const map = cityMap("florence"), network = resolveCityTransit(florenceSociety());
    assert.ok(network);
    const hung = resolveRealTransitStops(map, network, RESIDENT_SCALE).stops.filter(({ placement }) => placement.form === "wall");
    assert.deepEqual(hung.map(({ hubId }) => hubId), ["hub-olio-duomo"]);
    const vehicles = [...unpackVehicles(vehiclesPassingStops(map, network, RESIDENT_SCALE))], index = stopClearanceIndex(map);
    for (const { placement: { center: [x, z], facing: [fx, fz], ride, walkAt, box } } of hung) {
      assert.ok(Math.hypot(ride[0] - x, ride[1] - z) < 1.5, "at the stop, not down the street");
      assert.ok(index.inGroundBuilding(x - fx * .05, z - fz * .05) && !index.inGroundBuilding(x + fx * .05, z + fz * .05), "flat on the wall, facing the street");
      assert.ok(!vehicles.some((vehicle) => inTheWay(vehicle, x + fx * box.frontV, z + fz * box.frontV, .05 - STOP_VEHICLE_CLEARANCE)), "a hand clear of the buses");
      assert.ok(!vehicles.some((vehicle) => inTheWay(vehicle, walkAt[0], walkAt[1], -.05)), "its people stand where there is room");
      const mesh = citySolids();
      furnishPlacedStop(mesh, [x, z], [fx, fz], [walkAt[0], WALK_Y, walkAt[1]], [ride[0], WALK_Y, ride[1]], "bus", "wall", RESIDENT_SCALE, "@stop/hung");
      const lowest = Math.min(...mesh.faces.flatMap(({ points }) => points.map((point) => point[1] ?? 0)));
      assert.ok((lowest - WALK_Y) * CITY_UNIT > 2.35, `2.4 m up, over the heads (${((lowest - WALK_Y) * CITY_UNIT).toFixed(2)} m)`);
    }
  });

  test("baked stop placements reproduce fresh solving identically for every real-transit city", () => {
    for (const city of BAKED_CITIES) {
      const map = cityMap(city), network = resolveCityTransit(registryDocument("society/" + city));
      assert.ok(network?.placedStops, `${city} has baked placedStops in transit.json`);
      const baked = resolveRealTransitStops(map, network, RESIDENT_SCALE);
      const fresh = resolveRealTransitStops(map, network, RESIDENT_SCALE, false, true);
      assert.deepEqual(baked.stops, JSON.parse(JSON.stringify(fresh.stops)), `${city}: baked stops match fresh solving`);
      assert.deepEqual(baked.stopPoses, fresh.stopPoses, `${city}: baked stopPoses match fresh solving`);
      assert.deepEqual(baked.stationEntrances, fresh.stationEntrances, `${city}: baked stationEntrances match fresh solving`);
    }
  });
});
