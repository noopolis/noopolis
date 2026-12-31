import assert from "node:assert/strict";
import { test } from "vitest";
import type { LiveWorld } from "./live-routines.ts";
import { openingWalks } from "./opening-walks.ts";
import { linesRunning, openingWays } from "./opening-ways.ts";

// A street from home past the first stop to the shop, 300 metres of it, and a tram that runs on from there to work.
const world = JSON.parse(JSON.stringify({
  places: { home: { at: 0 }, shop: { at: 2 }, first: { at: 1 }, last: { at: 3 }, work: { at: 4 }, island: { at: 5 } },
  navigation: { nodes: [[0, 0, 0], [100, 0, 0], [100, 0, 200], [5000, 0, 0], [5060, 0, 0], [9, 0, 9]], links: [[0, 1], [1, 2], [3, 4]] },
  routes: { tram: { from: "first", to: "last", travel_ticks: 40, ride: { line: "tram-1", board: "a", alight: "b", access_ticks: 1, exit_ticks: 1 } } },
  services: { "tram-1": { mode: "tram", capacity: 50, stops: [{ id: "a", dwell_ticks: 2, travel_ticks: 40 }, { id: "b", dwell_ticks: 2, travel_ticks: 40 }] } },
  bodies: { one: { service: { line: "tram-1" } }, two: { service: { line: "tram-1" } } },
})) as LiveWorld;
const planner = { walkSpeed: 1, modes: {}, planner: true };

test("a walk follows the pavement and an island has none", () => {
  const metres = openingWalks(world);
  assert.equal(metres("home", "shop"), 300);
  assert.equal(metres("shop", "home"), 300);
  assert.equal(metres("home", "island"), Infinity);
});

test("a planner walks to the stop, rides and walks on, and a habit takes direct lines only", () => {
  const ways = openingWays(world, 10), way = ways("home", "work", planner);
  assert.equal(linesRunning(world).get("tram-1"), 2);
  assert.equal(way?.mode, "tram");
  assert.deepEqual(way?.rides.map(({ from, to, walk, travel, gap }) => ({ from, to, walk, travel, gap })), [{ from: "first", to: "last", walk: 10, travel: 40, gap: 42 }]);
  assert.equal(way?.walk, 6);
  assert.equal(ways("home", "work", { ...planner, planner: false }), undefined);
  assert.equal(ways("home", "shop", planner)?.mode, "walk");
  assert.equal(ways("home", "work", planner, "tram"), undefined);
});

test("a planner transfers across transit modes instead of walking past a rail hub", () => {
  const transfer = JSON.parse(JSON.stringify({
    places: { portal: { at: 0 }, hub: { at: 1 }, stop: { at: 2 }, work: { at: 3 } },
    navigation: { nodes: [[0, 0, 0], [5000, 0, 0], [8000, 0, 0], [8050, 0, 0]], links: [[1, 2], [2, 3]] },
    routes: {
      rail: { from: "portal", to: "hub", travel_ticks: 20, ride: { line: "train-1", board: "p", alight: "h", access_ticks: 1, exit_ticks: 1 } },
      tram: { from: "hub", to: "stop", travel_ticks: 15, ride: { line: "tram-1", board: "a", alight: "b", access_ticks: 1, exit_ticks: 1 } },
    },
    services: {
      "train-1": { mode: "train", capacity: 400, stops: [{ id: "p", dwell_ticks: 2, travel_ticks: 20 }, { id: "h", dwell_ticks: 2, travel_ticks: 20 }] },
      "tram-1": { mode: "tram", capacity: 120, stops: [{ id: "a", dwell_ticks: 2, travel_ticks: 15 }, { id: "b", dwell_ticks: 2, travel_ticks: 15 }] },
    },
    bodies: { t1: { service: { line: "train-1" } }, r1: { service: { line: "tram-1" } } },
  })) as LiveWorld;
  const way = openingWays(transfer, 10)("portal", "work", { walkSpeed: 1, modes: { train: 2, tram: 2, walk: 1 }, planner: true });
  assert.deepEqual(way?.rides.map((r) => r.lines[0]?.line), ["train-1", "tram-1"]);
});
