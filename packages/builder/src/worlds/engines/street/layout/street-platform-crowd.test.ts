import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import type { WalkWorld } from "../../../shared/layout/street-walk-routes.ts";
import type { PathEdge, Point3 } from "./street-path-types.ts";
import type { SampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { CrowdRouter } from "./street-platform-crowd.ts";
import type { StreetRoute, TransitSeat } from "./street-router-types.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { recordedWaitingPlaces, transitWaitingPlaces, waitingRiders } from "./street-platform-crowd.ts";

const groundGap = (a: readonly number[], b: readonly number[]): number => Math.hypot(must(a[0]) - must(b[0]), must(a[2]) - must(b[2]));

// The planner names the few router members it reads; the real router carries them.
const crowd = (router: StreetRoute): CrowdRouter => router as unknown as CrowdRouter;
// A waiting place always carries the full path its rider walks.
const walked = (seat: TransitSeat): SampledPath => must(seat.path) as SampledPath;

function distanceToPath(p: readonly number[], { from: a, to: b }: { from: Point3; to: Point3 }): number {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((must(p[0]) - a[0]) * dx + (must(p[2]) - a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(must(p[0]) - a[0] - t * dx, must(p[2]) - a[2] - t * dz);
}

test("the train forecourt holds a 19-person crowd beside the platform with an open boarding aisle", () => {
  const city = metropolisScene(amsterdamGrid(20, { layout: "metropolis" })), router = must(city.streetRouter);
  const stop = must(must(router.railLines[0]).stops[0]);
  const spots = Array.from({ length: 19 }, (_, i) => must(router.waitingPlace("train", stop, i)));
  for (const [i, spot] of spots.entries()) {
    const [x, , z] = spot.at;
    assert.ok(Math.abs(x - stop.walk[0]) < 7 && z < stop.walk[2] && stop.walk[2] - z < 4,
      "the whole crowd fits in the station forecourt");
    assert.ok(must(city.streetPaths).walk.edges.every((e: PathEdge) => distanceToPath(spot.at, e) >= .65),
      "stationary riders leave entrances, sidewalks and the boarding edge clear");
    for (const other of spots.slice(0, i))
      assert.ok(walked(other).legs.every(e => distanceToPath(spot.at, e) >= .65) &&
        walked(spot).legs.every(e => distanceToPath(other.at, e) >= .65), "occupied places leave a way to every other rider");
  }
});

test("rail crowds fill distinct walkable places on the station side, then spill onto connected footways", () => {
  for (const build of [metropolisScene, neighborhoodScene]) {
    const city = build(amsterdamGrid(2, { layout: "metropolis" })), router = must(city.streetRouter);
    const stop = must(must(router.railLines[0]).stops[0]), scale = must(city.residentScale);
    const spots = Array.from({ length: 48 }, (_, index) => must(router.waitingPlace("train", stop, index)));
    const near = spots.slice(0, 5);
    assert.ok(near.every(p => groundGap(p.at, stop.walk) < 6 * scale));
    for (const [i, spot] of spots.entries()) {
      assert.deepEqual(must(walked(spot).legs[0]).from, stop.walk);
      assert.ok(walked(spot).at(1).at.every((v: number, k: number) => Math.abs(v - must(spot.at[k])) < 1e-8));
      assert.ok(groundGap(spot.at, stop.ride) > .8 * scale);
      assert.ok(spots.slice(0, i).every(other => groundGap(other.at, spot.at) >= .789 * scale));
      for (let j = 1; j < walked(spot).legs.length; j++)
        assert.deepEqual(must(walked(spot).legs[j]).from, must(walked(spot).legs[j - 1]).to);
    }
  }
});

test("opposite visits and renamed services share one platform without moving a waiting passenger", () => {
  const project = amsterdamGrid(2, { layout: "metropolis" }), router = must(metropolisScene(project).streetRouter);
  const stops = must(router.railLines[0]).stops, stop = must(stops[0]), far = must(stops[1]);
  const service = (board: string, alight: string) => ({ mode: "train", stops: [
    { id: board, path: [[0, ...stop.ride, 0]] }, { id: alight, path: [[0, ...far.ride, 0]] },
  ] });
  // The routes carry only the ride; their endpoints are not read here.
  const world = {
    services: { outbound: service("A", "B"), inbound: service("A-return", "B-return") },
    routes: { out: { direction: "one_way", ride: { line: "outbound", board: "A", alight: "B" } },
      back: { direction: "one_way", ride: { line: "inbound", board: "A-return", alight: "B-return" } } },
    rules: { join: { do: [
      { action: "move", route: "out", agent: "brass", with: ["coil"] },
      { action: "move", route: "back", agent: "reed" },
    ] } },
  } as unknown as WalkWorld;
  // The waiting-place finder only distinguishes bus from everything else; the world names its rail mode "train".
  const train = "train" as "rail";
  const places = transitWaitingPlaces(world, crowd(router)), spot = must(places(train, stop, "reed")).at;
  assert.ok(groundGap(spot, must(places(train, stop, "brass")).at) > .78);
  assert.ok(groundGap(spot, must(places(train, stop, "coil")).at) > .78);
  const reopened = recordedWaitingPlaces({ ...project, worldFiles: { Simfile: JSON.stringify(world) } }, crowd(router));
  assert.deepEqual(must(reopened(train, stop, "reed")).at, spot);
  const visit = (id: string, service: string, board: string) => ({ id, service, board, stage: "waiting" });
  const transit = { physicalStops: new Map([["outbound", new Map([["A", stop.id]])],
    ["inbound", new Map([["A-return", stop.id]])]]) };
  const ranks = waitingRiders([visit("reed", "inbound", "A-return"), visit("brass", "outbound", "A")], transit);
  assert.deepEqual([...ranks.values()], [0, 1]);
});
