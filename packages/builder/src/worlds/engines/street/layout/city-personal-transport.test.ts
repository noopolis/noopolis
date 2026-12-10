// A world runs private vehicles only through the personal transport package: without it residents walk and ride
// public transport, with it each installed vehicle gets its movement profile, riders or drivers, and parking.
import { describe, expect, it } from "vitest";
import { emptySociety, resolvePersonalVehicles, type PersonalTransport, type SimCohort, type SimMovementProfile } from "@noopolis/model";
import { installCityCycling } from "./city-cycle-lower.ts";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { carDemand, cityDefaultTransport, cityPersonalVehicles } from "./city-personal-transport.ts";
import type { CityTrafficProfile } from "./city-traffic-config.ts";
import { installTrafficDemand } from "./city-traffic-demand.ts";

// A cycleway that zigzags enough to keep a node every ten metres through the map's simplification.
const way = (kind: MapWay["kind"], z: number): MapWay =>
  ({ kind, flags: 0, layer: 0, points: Array.from({ length: 13 }, (_, i): [number, number] => [i * 10 - 60, z + (i % 2) * 0.6]) });
const map = { ways: [way("cycleway", 0)], rails: [], furniture: [{ kind: "bike-rack", at: [10, 0] }] } as unknown as CityMap;
const city: CityTrafficProfile = {
  cityId: "test", carShare: 0.2, speedKmh: 25, walkSpeedMs: 1.3, driveSide: "right", vanCount: 0, taxiCount: 0,
  maxParkingPlaces: 4, maxTaxiRanks: 0, maxDepots: 0, signalCycleTicks: 16, signalOpenTicks: 8,
};

interface TestWorld {
  navigation: { nodes: number[][]; links: unknown[][]; flow_groups: boolean };
  places: Record<string, { kind: string; at: number; rest_capacity?: Record<string, number>; [key: string]: unknown }>;
  policies: Record<string, Record<string, unknown>>;
  cohorts: Record<string, SimCohort>;
  movement_profiles?: Record<string, SimMovementProfile>;
  access?: Record<string, Record<string, unknown>>;
}

function town(): TestWorld {
  return {
    navigation: { nodes: [[-40, 0, 4], [0, 0, 4], [40, 0, 4], [20, 0, 4], [-20, 0, 4]], links: [], flow_groups: true },
    places: {
      "map-home-row": { kind: "home", at: 0 }, "map-work-office": { kind: "office", at: 2 },
      "park-garage": { kind: "square", at: 3, rest_capacity: { car: 5000 } }, "park-lot": { kind: "square", at: 4, rest_capacity: { car: 5000 } },
    },
    policies: { commute: { kind: "goal_seeker", modes: { walk: 1 } } },
    cohorts: {
      commuters: {
        count: 2000, policy: "commute", start: "home", anchors: { home: ["map-home-row"], work: ["map-work-office"] },
        goals: [{ at: "home" }, { at: "work", stay: "8h" }, { at: "home" }],
      },
    },
  };
}

/** Lowers a world's personal vehicles as the city traffic does: car drivers, then the cycle vehicles. */
function lower(transport: PersonalTransport): TestWorld {
  const world = town(), vehicles = resolvePersonalVehicles(transport);
  installTrafficDemand({
    cityId: "test", profile: carDemand(city, vehicles).profile, world, startMinute: 360, parkingIds: ["park-garage", "park-lot"],
    depotIds: [], rankIds: [], ensureHomeCurb: () => true,
  });
  installCityCycling({
    world, map, cycling: undefined, vehicles, driveSide: "right", signals: [], walkNodes: [0, 1, 2, 3, 4], speedScale: 1, residentScale: 1,
    addLink: (from, to, options) => { world.navigation.links.push([from, to, options]); },
  });
  return world;
}

const privateProfiles = (world: TestWorld): string[] => Object.keys(world.movement_profiles ?? {}).sort();
const cohortIds = (world: TestWorld): string[] => Object.keys(world.cohorts).sort();

describe("personal transport package", () => {
  it("gives a world without it no private vehicles", () => {
    const world = lower({ vehicles: {} });
    expect(privateProfiles(world)).toEqual([]);
    expect(cohortIds(world)).toEqual(["commuters"]);
    expect(world.cohorts["commuters"]?.count).toBe(2000);
    expect(Object.values(world.places).some((place) => place.classes !== undefined)).toBe(false);
  });

  it("gives a world with it riders, drivers and parking for each installed vehicle", () => {
    const world = lower({ vehicles: { bicycle: { preset: "commuter" }, "e-bike": { look: "cargo" }, car: {} } });
    expect(privateProfiles(world)).toEqual(["bike", "ebike"]);
    expect(world.movement_profiles?.["bike"]?.speed).toBeCloseTo(19 / 3.6, 2);
    expect(world.movement_profiles?.["bike"]?.class_costs).toEqual({});
    const ids = cohortIds(world);
    expect(ids).toContain("commuters-riders");
    expect(ids).toContain("commuters-ebike-riders");
    expect(ids.some((id) => id.endsWith("-drivers"))).toBe(true);
    expect(world.cohorts["commuters-riders"]?.access).toBe("cyclist");
    expect(Object.values(world.places).some((place) => place.rest_capacity?.["ebike"] !== undefined)).toBe(true);
  });

  it("docks a shared fleet only at racks, a dozen to each", () => {
    const world = lower({ vehicles: { scooter: { preset: "shared" } } });
    const racks = Object.values(world.places).filter((place) => place.rest_capacity?.["scooter"] !== undefined);
    expect(racks.length).toBeGreaterThan(0);
    expect(racks.every((place) => place.label === "Bike rack" && place.rest_capacity?.["scooter"] === 12)).toBe(true);
    expect(world.movement_profiles?.["scooter"]?.rest_classes).toEqual(["bike_rack"]);
    expect(cohortIds(world).some((id) => id.endsWith("-drivers"))).toBe(false);
  });

  it("keeps a real city's own bicycles and cars until the project chooses, and none once it removes them", () => {
    const amsterdam = { ...emptySociety("Amsterdam"), sceneRenderer: "amsterdam", worldLayout: "amsterdam" };
    expect(Object.keys(cityDefaultTransport(amsterdam, undefined).vehicles)).toEqual(["bicycle", "car"]);
    expect(cityPersonalVehicles(amsterdam, undefined).find((vehicle) => vehicle.id === "bicycle")?.share).toBe(0.33);
    expect(cityPersonalVehicles({ ...amsterdam, liveSession: { personalTransport: { vehicles: {} } } }, undefined)).toEqual([]);
  });
});
