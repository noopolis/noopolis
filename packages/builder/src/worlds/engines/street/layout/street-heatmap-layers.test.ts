import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { StreetBuilding, StreetScene } from "./street-scene.ts";
import { aggregateActivityLoads, aggregateTransitLoads, createHeatmapSceneIndex } from "./street-heatmap-layers.ts";

function makeBuilding(id: string, name: string, kind: string, use: string, x: number, z: number, members = 0): StreetBuilding {
  return {
    id,
    name,
    kind,
    use,
    members: Array.from({ length: members }, (_, i) => ({
      id: `${id}-p${i}`, name: `P${i}`, role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [],
    })),
    plan: { floors: [] },
    district: "d1",
    x,
    z,
    side: 1,
    shell: { base: 0, width: 12, depth: 12, height: 8, first: 0, end: 0 },
    entrance: [x, 0, z],
    anchor: [x, 0, z],
    unitSites: [],
  };
}

function sampleScene(): Pick<StreetScene, "buildings" | "places" | "districts" | "transit" | "streetRouter"> {
  const home = makeBuilding("b-home", "Canal House", "house", "home", 10, 10, 4);
  const work = makeBuilding("b-work", "Tech Hub", "workplace", "work", 40, 20, 6);
  const plaza = makeBuilding("b-plaza", "Dam Square", "park", "park", 25, 30, 0);
  const cafe = makeBuilding("b-cafe", "Corner Cafe", "cafe", "venue", 15, 25, 0);
  const buildings = new Map<string, StreetBuilding>([
    [home.id, home],
    [work.id, work],
    [plaza.id, plaza],
    [cafe.id, cafe],
  ]);
  const transit: NonNullable<StreetScene["transit"]> = {
    stations: new Map([
      ["st-1", { id: "st-1", stop: "stop-a", line: "line-u2", name: "Alexanderplatz", mode: "subway", terminal: true, at: [0, 0, 0], walk: [0, 0, 0], ride: [0, 0, 0] }],
      ["st-2", { id: "st-2", stop: "stop-b", line: "line-u2", name: "Stadtmitte", mode: "subway", terminal: false, at: [50, 0, 0], walk: [50, 0, 0], ride: [50, 0, 0] }],
    ]),
    names: new Map([["line-u2", new Map([["stop-a", "Alexanderplatz"], ["stop-b", "Stadtmitte"]])]]),
    physicalStops: new Map(),
    managed: new Set(["subway"]),
    explicit: true,
    modes: new Set(["subway"]),
    odometer: false,
    lines: new Map([
      ["line-u2", { id: "line-u2", ref: "U2", name: "U2", mode: "subway", colour: "#da421e", vehicleModel: "metro", capacity: 80, underground: true }],
    ]),
    stopPoses: new Map([
      ["line-u2", new Map([["stop-a", [0, 0, 0]], ["stop-b", [50, 0, 0]]])],
    ]),
  };
  return {
    buildings,
    places: new Map(),
    districts: new Map(),
    transit,
  };
}

describe("street-heatmap-layers", () => {
  test("aggregates transit lines and stops including underground metro vehicles and waiting riders", () => {
    const index = createHeatmapSceneIndex(sampleScene());
    const snap = aggregateTransitLoads(index, null, {
      vehicles: [
        { at: [10, -4, 0], mode: "subway", service: "line-u2", underground: true, stop: "stop-a", passengers: ["a1", "a2", "a3", "a4"] },
      ],
      agents: [
        { id: "a5", moving: true, mode: "subway", service: "line-u2", stage: "wait", board: "stop-a" },
      ],
    });
    assert.equal(snap.activeVehicles, 1);
    assert.equal(snap.totalRiders, 4);
    assert.equal(snap.activeLines, 1);
    assert.ok(snap.lines[0]!.loadRatio > 0);
    const stopA = snap.stops.find((s) => s.stop.label === "Alexanderplatz");
    assert.ok(stopA && stopA.load > 0);
  });

  test("distributes coarse jump transit flows across matching lines when vehicles are not materialized", () => {
    const index = createHeatmapSceneIndex(sampleScene());
    const snap = aggregateTransitLoads(index, null, {
      vehicles: [],
      flows: { byProfile: { subway: 30 }, byCorridor: {} },
    });
    assert.equal(snap.totalRiders, 30);
    assert.equal(snap.activeLines, 1);
    assert.ok(snap.lines[0]!.loadRatio > 0.5);
  });

  test("aggregates activity density across homes, workplaces, squares, venues, and moving walkers", () => {
    const index = createHeatmapSceneIndex(sampleScene());
    const snap = aggregateActivityLoads(index, {
      crowd: { at: { "b-home": 12, "b-work": 24, "b-plaza": 8, "b-cafe": 6 }, travelling: 2 },
      walkers: [{ at: [22, 0, 28] }, { at: [24, 0, 29] }],
    });
    assert.equal(snap.atHomes, 12);
    assert.equal(snap.atWork, 24);
    assert.equal(snap.atVenues, 6);
    assert.equal(snap.atSquares, 10);
    assert.equal(snap.totalPeople, 52);
    assert.ok(snap.points.every((p) => p.intensity > 0 && p.intensity <= 1));
  });

  test("falls back to base members when paused before crowd counts arrive", () => {
    const index = createHeatmapSceneIndex(sampleScene());
    const snap = aggregateActivityLoads(index, { walkers: [] });
    assert.equal(snap.atHomes, 4);
    assert.equal(snap.atWork, 6);
    assert.equal(snap.totalPeople, 10);
  });
});
