import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import type { LiveTransitVehicle, ServiceCircuit } from "../layout/station-departures.ts";
import { isFriedrichstrasse, stationFrame } from "../three/berlin-friedrichstrasse.ts";
import { stationPlatformWaiters } from "./street-platform-waiters.ts";

const services: Readonly<Record<string, ServiceCircuit>> = {
  "line-s7": {
    mode: "train",
    stops: [
      { id: "hauptbahnhof", dwell_ticks: 4, travel_ticks: 18 },
      { id: "friedrichstrasse-r", dwell_ticks: 4, travel_ticks: 12 },
      { id: "friedrichstrasse", dwell_ticks: 4, travel_ticks: 18 },
    ],
  },
};

describe("Living station platform waiting crowd", () => {
  const map = cityMap("berlin");
  const cover = map.cover.find((c) => isFriedrichstrasse(map.city, c))!;

  it("places 20 to 60 animated commuters from real hub demand, with zero when hub is empty", () => {
    const empty = stationPlatformWaiters("berlin", map, {}, services, [], [], 616, 15, 1);
    assert.equal(empty.length, 0);

    const waiters = stationPlatformWaiters(
      "berlin", map, { "hub-friedrichstrasse": 618 }, services, [], [], 616, 15, 1,
    );
    assert.ok(waiters.length >= 20 && waiters.length <= 60, `expected 20..60 waiters, got ${waiters.length}`);
    const activities = new Set(waiters.map((w) => w.activity));
    assert.ok(waiters.some((w) => w.posture === "seated" && w.activity === "checking"), "expected seated bench sitters checking phones");
    assert.ok(activities.has("talking") && activities.has("listening"), "expected small conversation groups");
    assert.ok(activities.has("checking"), "expected phone/timetable checkers");
    assert.ok(activities.has("browsing"), "expected board watchers");
    assert.ok(waiters.every((w) => w.activity), "nobody stands without an active posture/activity");

    // Every waiter must stand on the solid platform deck outside all stairwell/lift holes.
    const [outer, ...holes] = cover.rings;
    for (const w of waiters) {
      const pt: [number, number] = [w.at![0]!, w.at![2]!];
      assert.ok(pointInRing(pt, outer!), `${w.id} outside platform outer deck`);
      assert.ok(!holes.some((h) => pointInRing(pt, h)), `${w.id} inside stairwell or lift hole`);
    }
  });

  it("walks track-side commuters toward the safety edge as a train approaches and replays deterministically", () => {
    const farTrain: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", nextStop: "friedrichstrasse-r", progress: 0.1, waiting: false },
    ];
    const nearTrain: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", nextStop: "friedrichstrasse-r", progress: 0.90, waiting: false },
    ];
    const atPlat: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", stop: "friedrichstrasse-r", waiting: true, dwellSince: 620, dwellUntil: 622 },
    ];

    const farWaiters = stationPlatformWaiters("berlin", map, { "hub-friedrichstrasse": 400 }, services, farTrain, [], 610, 15, 1);
    const nearWaiters = stationPlatformWaiters("berlin", map, { "hub-friedrichstrasse": 400 }, services, nearTrain, [], 618, 15, 1);
    const arrivedWaiters = stationPlatformWaiters("berlin", map, { "hub-friedrichstrasse": 400 }, services, atPlat, [], 620, 15, 1);

    const meanTrack6V = (list: typeof farWaiters) => {
      const vs = list.map((w) => stationFrame([w.at![0]!, w.at![2]!])[1]).filter((v) => v < 5);
      return vs.reduce((a, b) => a + b, 0) / vs.length;
    };
    assert.ok(meanTrack6V(nearWaiters) < meanTrack6V(farWaiters) - 0.15, "waiters move toward Track 6 edge when S7 approaches");
    assert.ok(nearWaiters.some((w) => w.moving), "approaching commuters actively walk toward the edge");
    assert.ok(meanTrack6V(arrivedWaiters) <= meanTrack6V(nearWaiters), "arrived waiters wait right behind safety edge flanking doors");

    // Exact replay determinism.
    const replay = stationPlatformWaiters("berlin", map, { "hub-friedrichstrasse": 400 }, services, nearTrain, [], 618, 15, 1);
    assert.deepEqual(replay, nearWaiters);
  });
});
