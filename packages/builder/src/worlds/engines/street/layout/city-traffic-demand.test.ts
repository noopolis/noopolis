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

describe("the city's vans and taxis", () => {
  // A new society in an empty city: one household, one company and the home its staff get. With so few places,
  // the vans and taxis once took every one as a stop, and their couriers stood inside the family home.
  const newSociety = (): DemandWorld => ({
    navigation: { nodes: [[0, 0, 0], [10, 0, 0], [20, 0, 0], [30, 0, 0], [40, 0, 0], [50, 0, 0]] },
    places: {
      family: { at: 0 }, company: { at: 1 }, "company-homes": { at: 2 },
      "park-lot": { kind: "square", at: 3 }, "depot-yard": { kind: "square", at: 4 }, "taxi-rank-stand": { kind: "square", at: 5 },
    },
    presence: { ana: "family", ben: "family", cor: "company-homes" },
    actors: { ana: { goals: [{ at: "family" }, { at: "company", stay: "8h" }, { at: "family" }] } },
  });
  const stops = (world: DemandWorld): Set<string> => new Set(Object.values(world.cohorts ?? {})
    .flatMap((cohort) => Object.entries(cohort.anchors ?? {}).filter(([key]) => key !== cohort.start).flatMap(([, ids]) => ids as string[])));

  it("never stop at a home", () => {
    const world = newSociety();
    installTrafficDemand({
      cityId: "test", profile: { ...profile, carShare: 0, vanCount: 6, taxiCount: 6 }, world, startMinute: 360,
      parkingIds: ["park-lot"], depotIds: ["depot-yard"], rankIds: ["taxi-rank-stand"], ensureHomeCurb: () => true,
    });
    expect(Object.keys(world.cohorts ?? {}).sort()).toEqual(["city-taxis", "delivery-vans"]);
    expect([...stops(world)].sort()).toEqual(["company", "taxi-rank-stand"]);
  });

  // A story of one couple at home (the Almagro flat): their home and its shared room are the only named places. The
  // city's drivers once lived and worked in that flat, and its vans and taxis stopped in its shared room.
  it("never live in, work in or stop at a couple's home or its shared room", () => {
    const world: DemandWorld = {
      navigation: { nodes: [[0, 0, 0], [10, 0, 0], [20, 0, 0], [30, 0, 0], [40, 0, 0]] },
      places: {
        flat: { at: 0 }, shared_room_flat: { at: 1 },
        "park-lot": { kind: "square", at: 2 }, "depot-yard": { kind: "square", at: 3 }, "taxi-rank-stand": { kind: "square", at: 4 },
      },
      presence: { mara: "flat", julian: "flat" },
    };
    installTrafficDemand({
      cityId: "test", profile: { ...profile, vanCount: 6, taxiCount: 6 }, world, startMinute: 420,
      parkingIds: ["park-lot"], depotIds: ["depot-yard"], rankIds: ["taxi-rank-stand"], ensureHomeCurb: () => true,
    });
    const anchors = Object.values(world.cohorts ?? {}).flatMap((cohort) => Object.values(cohort.anchors ?? {}).flatMap((ids) => ids as string[]));
    expect(Object.keys(world.cohorts ?? {}).sort()).toEqual(["city-taxis", "delivery-vans"]);
    expect(anchors).not.toContain("flat");
    expect(anchors).not.toContain("shared_room_flat");
  });
});

describe("the city's cars and opening hours", () => {
  // A bakery open 06:30 to 18:00 and an office open 07:00 to 19:00, both where the family goes each day.
  const hours: Record<string, readonly [number, number]> = { bakery: [390, 1080], office: [420, 1140] };
  const town = (): DemandWorld => ({
    navigation: { nodes: [[0, 0, 0], [10, 0, 0], [20, 0, 0], [30, 0, 0], [40, 0, 0], [50, 0, 0], [60, 0, 0], [70, 0, 0], [80, 0, 0]] },
    places: {
      home: { at: 0 }, bakery: { at: 1 }, office: { at: 2 }, "home-2": { at: 6 }, "home-3": { at: 7 }, "home-4": { at: 8 },
      "park-lot": { kind: "square", at: 3 }, "depot-yard": { kind: "square", at: 4 }, "taxi-rank-stand": { kind: "square", at: 5 },
    },
    presence: { gijs: "home", lieke: "home", ada: "home-2", bo: "home-3", cas: "home-4" },
    actors: { gijs: { goals: [{ at: "home" }, { at: "bakery", stay: "8h" }, { at: "home" }] },
      lieke: { goals: [{ at: "home" }, { at: "office", stay: "8h" }, { at: "home" }] } },
  });

  it("never drive anyone to a place that is shut while they would be there", () => {
    const world = town();
    installTrafficDemand({
      cityId: "test", profile: { ...profile, vanCount: 6, taxiCount: 6 }, world, startMinute: 360,
      parkingIds: ["park-lot"], depotIds: ["depot-yard"], rankIds: ["taxi-rank-stand"], ensureHomeCurb: () => true,
      openThrough: (id, from, to) => { const open = hours[id]; return !open || (from >= open[0] && to <= open[1]); },
    });
    const anchors = (cohort: string, key: string): string[] => (world.cohorts?.[cohort]?.anchors?.[key] as string[] | undefined) ?? [];
    expect(anchors("city-drivers", "dest")).toEqual(["office"]);
    for (const privateHome of ["home", "home-2", "home-3", "home-4"]) {
      expect(anchors("city-drivers", "home")).not.toContain(privateHome);
    }
    expect(anchors("city-taxis", "fare3")).not.toContain("bakery");
    expect(anchors("city-taxis", "fare1")).toContain("bakery");
  });
});
