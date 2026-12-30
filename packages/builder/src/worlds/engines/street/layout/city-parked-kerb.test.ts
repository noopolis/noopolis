import assert from "node:assert/strict";
import { it } from "vitest";
import { CITY_UNIT, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import { sampleRoadRoute } from "./street-traffic-routes.ts";
import { buildSessionRoadTraffic } from "./street-traffic-placement.ts";

const { sedan, van } = VEHICLE_SIZES, m = (metres: number): number => metres / CITY_UNIT;

it("parked cars of a real city stand beside the lanes, outside the houses, and hardly a place is lost", () => {
  for (const city of ["florence", "amsterdam"] as const) {
    const { settings, worldFiles } = prepareSession(validateSociety(registryDocument(`society/${city}`))).input!;
    const view = buildSessionRoadTraffic({ driveSide: settings.trafficDriveSide, signals: settings.trafficSignals, places: settings.trafficPlaces, road: settings.trafficRoad })!;
    const places = Object.values(settings.trafficPlaces!), spots = places.flatMap((place) => place.spots.map((at) => ({ at, size: place.kind === "depot" ? van : sedan })));
    assert.ok(spots.length >= .8 * places.reduce((sum, { capacity }) => sum + Math.min(capacity, 4), 0), `${city} keeps ${spots.length} places`);
    const lanes = view.routes.flatMap((route) => Array.from({ length: Math.floor(route.length / .5) }, (_, i) => sampleRoadRoute(route, i * .5, view.driveSide, PEOPLE_SCALE)));
    // The buses' own lines count too: a van parked in one stops two buses that meet there.
    const lines = Object.values(JSON.parse(worldFiles!["./world-data/services.json"]!) as Record<string, { mode: string; stops: { path?: number[][] }[] }>);
    for (const { mode, stops } of lines) if (mode === "bus") for (const { path = [] } of stops) for (let i = 0; i + 1 < path.length; i++) {
      const [, ax = 0, , az = 0] = path[i]!, [, bx = 0, , bz = 0] = path[i + 1]!, far = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < far; d += .5) lanes.push([ax + (bx - ax) * d / far, 0, az + (bz - az) * d / far, Math.atan2(bz - az, bx - ax)]);
    }
    for (const { at: [x, , z, h], size } of spots) {
      let deep = 0;
      for (const [lx, , lz, lh] of lanes) if (Math.abs(lx - x) < 5 && Math.abs(lz - z) < 5)
        deep = Math.max(deep, boxOverlap(x, z, Math.cos(h), Math.sin(h), m(size.length / 2), m(size.width / 2), lx, lz, Math.cos(lh), Math.sin(lh), m(van.length / 2), m(van.width / 2)));
      assert.ok(deep * CITY_UNIT <= .06, `${city}: a car at ${x}, ${z} stands ${(deep * CITY_UNIT).toFixed(2)} m in a lane`);
      assert.equal(stopClearanceIndex(cityMap(city)).inGroundBuilding(x, z), false);
    }
  }
}, 60_000);
