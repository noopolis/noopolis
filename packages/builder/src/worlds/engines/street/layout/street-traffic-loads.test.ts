import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { StreetNetwork } from "./street-path-types.ts";
import { aggregateTrafficLoads, createTrafficCorridorIndex, createTrafficSmoothState } from "./street-traffic-loads.ts";

function sampleNetwork(): StreetNetwork {
  const walk = new StreetGraph();
  const road = new StreetGraph();
  const track = new StreetGraph();
  const river = new StreetGraph();
  walk.link([0, 0, 0], [60, 0, 0], "walkway", "walk/damrak");
  road.link([0, 0, 2], [60, 0, 2], "road", "road/damrak");
  track.link([0, 0, 4], [60, 0, 4], "track", "track/tram-2");
  return {
    walk,
    road,
    track,
    river,
    ports: new Map(),
    parking: new Map(),
    lamps: [],
    roads: [{ id: "road/damrak", label: "Damrak", kind: "road", points: [[0, 0, 2], [60, 0, 2]], halfWidth: 4, lanes: 2 }],
    walkways: [{ id: "walk/damrak", label: "Damrak sidewalk", kind: "walkway", points: [[0, 0, 0], [60, 0, 0]], halfWidth: 2 }],
    stops: {},
  };
}

describe("street-traffic-loads", () => {
  test("reads Simfile flows.byLink with profile split and capacity when available", () => {
    const index = createTrafficCorridorIndex(sampleNetwork());
    const snap = aggregateTrafficLoads(index, {
      flows: {
        byProfile: { walker: 14, tram: 2 },
        byCorridor: { "road/damrak": 16 },
        byLink: {
          "0>1": { link: "0>1", corridor: "road/damrak", from: 0, to: 1, load: 16, capacity: 16, byProfile: { walker: 14, tram: 2 } },
        },
      },
      walkers: [],
      vehicles: [],
    });
    assert.equal(snap.source, "flows");
    const damrak = snap.corridors.find((c) => c.corridor.id === "road/damrak");
    assert.ok(damrak);
    assert.equal(damrak.people, 14);
    assert.equal(damrak.vehicles, 2);
    assert.equal(damrak.transitActive, true);
    assert.ok(damrak.peopleRatio >= 0.85);
    assert.ok(snap.hotspots.length >= 1);
  });

  test("falls back to live walker and vehicle poses with O(1) spatial lookup and delay hotspots", () => {
    const index = createTrafficCorridorIndex(sampleNetwork());
    const smooth = createTrafficSmoothState(index.corridors.length);
    const snap = aggregateTrafficLoads(
      index,
      {
        walkers: [
          { at: [20, 0, 0.2], mode: "walk", footFlow: "waiting" },
          { at: [24, 0, 0.1], mode: "walk", footFlow: "walking" },
        ],
        vehicles: [
          { at: [30, 0, 2.2], mode: "tram", service: "line-2", waiting: false },
          { at: [34, 0, 2.0], mode: "car", waiting: true },
        ],
        crowd: { at: { home: 10 }, travelling: 10 },
      },
      smooth,
    );
    assert.equal(snap.source, "live");
    assert.equal(snap.totalPeople, 10);
    assert.equal(snap.totalVehicles, 2);
    assert.equal(snap.transitVehicles, 1);
    assert.ok(snap.corridors.some((c) => c.people > 0));
    assert.ok(snap.corridors.some((c) => c.vehicles > 0 && c.transitActive));
    assert.ok(snap.hotspots.some((h) => h.delayed >= 1));
  });
});
