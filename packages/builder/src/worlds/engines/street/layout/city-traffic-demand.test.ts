import { describe, expect, it } from "vitest";
import type { CityTrafficProfile } from "./city-traffic-config.ts";
import { installTrafficDemand, type DemandWorld } from "./city-traffic-demand.ts";

const profile: CityTrafficProfile = {
  cityId: "test", carShare: 0.2, speedKmh: 25, walkSpeedMs: 1.3, driveSide: "right", vanCount: 0, taxiCount: 0,
  maxParkingPlaces: 4, maxTaxiRanks: 0, maxDepots: 0, signalCycleTicks: 16, signalOpenTicks: 8,
};

const commuters = (home: string): DemandWorld => ({
  navigation: { nodes: [[0, 0, 0], [100, 0, 0], [200, 0, 0], [300, 0, 0], [400, 0, 0]] },
  places: {
    "hub-square": { kind: "square", at: 0 },
    "map-home-row": { kind: "home", at: 1 },
    "map-work-office": { kind: "office", at: 2 },
    "park-garage": { kind: "square", at: 3, rest_capacity: { car: 5000 } },
    "park-lot": { kind: "square", at: 4, rest_capacity: { car: 5000 } },
  },
  cohorts: {
    commuters: {
      count: 2000, start: "home", anchors: { home: [home], work: ["map-work-office"] },
      goals: [{ at: "home" }, { at: "work", stay: "8h" }, { at: "home" }],
    },
  },
});

const driverHomes = (world: DemandWorld): string[] => Object.entries(world.cohorts ?? {})
  .filter(([id]) => /^commuters(-\d+)?-drivers$/u.test(id))
  .flatMap(([, cohort]) => (cohort.anchors?.["home"] as string[] | undefined) ?? []);

const install = (world: DemandWorld): void => installTrafficDemand({
  cityId: "test", profile, world, startMinute: 360, parkingIds: ["park-garage", "park-lot"], depotIds: [], rankIds: [],
  ensureHomeCurb: () => true,
});

describe("installTrafficDemand", () => {
  it("parks the cars of commuters who arrive on a square in the city's garages, not on the square", () => {
    const world = commuters("hub-square");
    install(world);
    const homes = driverHomes(world);
    expect(homes.length).toBeGreaterThan(0);
    expect(homes).not.toContain("hub-square");
    expect(new Set(homes)).toEqual(new Set(["park-garage", "park-lot"]));
  });

  it("keeps commuters who live on a street parked at their own curb", () => {
    const world = commuters("map-home-row");
    install(world);
    expect(driverHomes(world)).toEqual(["map-home-row"]);
  });
});
