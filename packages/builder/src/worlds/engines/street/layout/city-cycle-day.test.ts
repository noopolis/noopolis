// All-day bicycle demand lowering: portal-starting cohorts never get stranded at off-map rail portals;
// in walkingDay (`flow_demand`) cities their carved cyclists ride rack-to-rack across the full day
// (midday, afternoon, evening) without adding pedestrian walk legs, and every modern real city with a
// surveyed cycling share lowers an active cycle network.
import { describe, expect, it } from "vitest";
import { resolvePersonalVehicles, type SimCohort } from "@noopolis/model";
import { installCityCycling } from "./city-cycle-lower.ts";
import { rackQuadrants, rehomePortalRiders } from "./city-cycle-day.ts";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { findCityById } from "./city-registry.ts";

const way = (kind: MapWay["kind"], z: number): MapWay =>
  ({ kind, flags: 0, layer: 0, points: Array.from({ length: 13 }, (_, i): [number, number] => [i * 10 - 60, z + (i % 2) * 0.6]) });
const map = {
  ways: [way("cycleway", 0), way("cycleway", 20)],
  rails: [],
  furniture: [
    { kind: "bike-rack", at: [-50, 0] }, { kind: "bike-rack", at: [50, 0] },
    { kind: "bike-rack", at: [-50, 20] }, { kind: "bike-rack", at: [50, 20] },
  ],
} as unknown as CityMap;

function makeWorld(withFlowDemand: boolean) {
  return {
    navigation: {
      nodes: [[-50, 0, 2], [50, 0, 2], [-50, 0, 22], [50, 0, 22], [500, 0, 500]],
      links: [] as unknown[][],
      flow_groups: true,
      ...(withFlowDemand && { flow_demand: { version: 1, walkers: Array<number>(24).fill(100), visits: [] } }),
    },
    places: {
      "map-portal-west-rail": { kind: "square", at: 4 },
      "map-work-office": { kind: "office", at: 1 },
      "map-home-row": { kind: "home", at: 0 },
    } as Record<string, Record<string, unknown>>,
    policies: { commute: { kind: "goal_seeker", modes: { walk: 1, train: 2 } } } as Record<string, Record<string, unknown>>,
    cohorts: {
      "portal-commuters": {
        count: 3000, policy: "commute", start: "home",
        anchors: { home: ["map-portal-west-rail"], work: ["map-work-office"] },
        goals: [{ at: "work", stay: "8h" }, { at: "home" }],
      },
      "local-residents": {
        count: 1000, policy: "commute", start: "home",
        anchors: { home: ["map-home-row"], work: ["map-work-office"] },
        goals: [{ at: "work", stay: "8h" }, { at: "home" }],
      },
    } as Record<string, SimCohort>,
  };
}

describe("all-day city bicycle lowering", () => {
  it("skips portal-starting cohorts when flow_demand is absent so they are never stranded", () => {
    const world = makeWorld(false);
    const vehicles = resolvePersonalVehicles({ vehicles: { bicycle: { preset: "commuter" } } });
    installCityCycling({
      world, map, cycling: undefined, vehicles, driveSide: "right", signals: [], walkNodes: [0, 1, 2, 3],
      speedScale: 1, residentScale: 1, addLink: (from, to, options) => { world.navigation.links.push([from, to, options]); },
    });
    expect(world.cohorts["portal-commuters-riders"]).toBeUndefined();
    expect(world.cohorts["portal-commuters"]?.count).toBe(3000);
    expect(world.cohorts["local-residents-riders"]?.count).toBeGreaterThan(0);
  });

  it("re-homes portal-starting riders onto rack-to-rack all-day waves when flow_demand is present", () => {
    const world = makeWorld(true);
    const vehicles = resolvePersonalVehicles({ vehicles: { bicycle: { preset: "commuter" } } });
    const meta = installCityCycling({
      world, map, cycling: undefined, vehicles, driveSide: "right", signals: [], walkNodes: [0, 1, 2, 3],
      speedScale: 1, residentScale: 1, addLink: (from, to, options) => { world.navigation.links.push([from, to, options]); },
    });
    expect(meta).toBeDefined();
    const racks = new Set(Object.keys(meta!.racks));
    const rehomed = world.cohorts["portal-commuters-riders"];
    expect(rehomed).toBeDefined();
    expect((rehomed?.count ?? 0) + (world.cohorts["portal-commuters"]?.count ?? 0)).toBe(3000);
    // Every anchor must be a bike_parking rack so trips ride on class c with zero walk legs.
    const origin = rehomed?.anchors?.["origin"] as string[];
    const dest = rehomed?.anchors?.["dest"] as string[];
    expect(origin.length).toBeGreaterThan(0);
    expect(dest.length).toBeGreaterThan(0);
    expect(origin.every((id) => racks.has(id))).toBe(true);
    expect(dest.every((id) => racks.has(id))).toBe(true);
    expect(origin.some((id) => id.startsWith("map-portal-"))).toBe(false);
    expect(rehomed?.goals?.length).toBeGreaterThanOrEqual(1);
  });

  it("balances wave counts and preserves exact total population", () => {
    const racks = {
      "bike-rack-0": { at: [-20, 0, -20] as const, osm: true },
      "bike-rack-1": { at: [20, 0, -20] as const, osm: true },
      "bike-rack-2": { at: [20, 0, 20] as const, osm: true },
      "bike-rack-3": { at: [-20, 0, 20] as const, osm: true },
    };
    expect(rackQuadrants(racks)).toHaveLength(4);
    const input: [string, SimCohort][] = [
      ["a-riders", { count: 7500, policy: "p", start: "home", anchors: { home: ["map-portal-west-rail"] }, goals: [] }],
      ["b-riders", { count: 4000, policy: "p", start: "home", anchors: { home: ["map-portal-west-rail"] }, goals: [] }],
      ["c-riders", { count: 2500, policy: "p", start: "home", anchors: { home: ["map-portal-west-rail"] }, goals: [] }],
      ["d-riders", { count: 1500, policy: "p", start: "home", anchors: { home: ["map-portal-west-rail"] }, goals: [] }],
      ["e-riders", { count: 1000, policy: "p", start: "home", anchors: { home: ["map-portal-west-rail"] }, goals: [] }],
    ];
    const out = rehomePortalRiders(input, racks);
    expect(out.reduce((sum, [, c]) => sum + (c.count ?? 0), 0)).toBe(16500);
    // Every wave uses opposite quadrants so origin and dest are disjoint.
    for (const [, c] of out) {
      const origin = new Set(c.anchors?.["origin"] as string[]);
      const dest = c.anchors?.["dest"] as string[];
      expect(dest.some((id) => origin.has(id))).toBe(false);
    }
  });

  it("declares surveyed cycling shares for Amsterdam NDSM, Tokyo, Florence and New York", () => {
    for (const id of ["amsterdam", "amsterdam-ndsm", "berlin", "paris", "tokyo", "florence", "new-york"]) {
      const cycling = findCityById(id)?.definition.traffic?.cycling;
      expect(cycling?.share, id).toBeGreaterThan(0);
      expect(cycling?.source.url, id).toMatch(/^https:\/\//);
    }
  });
});
