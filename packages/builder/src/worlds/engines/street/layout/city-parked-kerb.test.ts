import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { readBusLines } from "./street-bus-lines.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import { sampleRoadRoute } from "./street-traffic-routes.ts";
import { buildSessionRoadTraffic } from "./street-traffic-placement.ts";

const { bus, sedan, van } = VEHICLE_SIZES, m = (metres: number): number => metres / CITY_UNIT;

it("parked cars of a real city stand beside the lanes, outside the houses, and hardly a place is lost", () => {
  for (const city of ["florence", "amsterdam"] as const) {
    const { settings } = prepareSession(validateSociety(registryDocument(`society/${city}`))).input!;
    const view = buildSessionRoadTraffic({ driveSide: settings.trafficDriveSide, signals: settings.trafficSignals, places: settings.trafficPlaces, road: settings.trafficRoad })!;
    const places = Object.values(settings.trafficPlaces!), spots = places.flatMap((place) => place.spots.map((at) => ({ at, size: place.kind === "depot" ? van : sedan })));
    assert.ok(spots.length >= .8 * places.reduce((sum, { capacity }) => sum + Math.min(capacity, 4), 0), `${city} keeps ${spots.length} places`);
    const lanes = view.routes.flatMap((route) => Array.from({ length: Math.floor(route.length / .5) }, (_, i) => sampleRoadRoute(route, i * .5, view.driveSide, PEOPLE_SCALE)));
    // The buses count too, where they really drive: one that cannot pass a parked car blocks the street.
    const buses = [...readBusLines(settings.trafficRoad!.busLines!).values()].flatMap((line) => Array.from({ length: Math.floor(line.length / .5) }, (_, i) => line.at(i * .5)));
    for (const { at: [x, , z, h], size } of spots) {
      let deep = 0;
      for (const [lx, , lz, lh] of lanes) if (Math.abs(lx - x) < 5 && Math.abs(lz - z) < 5)
        deep = Math.max(deep, boxOverlap(x, z, Math.cos(h), Math.sin(h), m(size.length / 2), m(size.width / 2), lx, lz, Math.cos(lh), Math.sin(lh), m(van.length / 2), m(van.width / 2)));
      assert.ok(deep * CITY_UNIT <= .06, `${city}: a car at ${x}, ${z} stands ${(deep * CITY_UNIT).toFixed(2)} m in a lane`);
      for (const [bx, bz, bh] of buses) if (Math.abs(bx - x) < 5 && Math.abs(bz - z) < 5)
        assert.equal(boxOverlap(x, z, Math.cos(h), Math.sin(h), m(size.length / 2), m(size.width / 2), bx, bz, Math.cos(bh), Math.sin(bh), m(bus.length / 2), m(bus.width / 2), m(.14)), 0, `${city}: a car at ${x}, ${z} stands in the way of a bus`);
      assert.equal(stopClearanceIndex(cityMap(city)).inGroundBuilding(x, z), false);
    }
  }
}, 60_000);
