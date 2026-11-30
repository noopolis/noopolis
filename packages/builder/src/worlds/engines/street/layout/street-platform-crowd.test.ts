// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { recordedWaitingPlaces, transitWaitingPlaces, waitingRiders } from "./street-platform-crowd.ts";

const groundGap = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

function distanceToPath(p, { from: a, to: b }) {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[2] - a[2] - t * dz);
}

test("the Lockside train forecourt holds the recorded 19-person crowd beside the platform with an open boarding aisle", () => {
  const city = metropolisScene(canalMetropolis(50)), router = city.streetRouter;
  const stop = router.railLines[0].stops[0];
  const spots = Array.from({ length: 19 }, (_, i) => router.waitingPlace("train", stop, i));
  for (const [i, spot] of spots.entries()) {
    const [x, , z] = spot.at;
    assert.ok(Math.abs(x - stop.walk[0]) < 7 && z < stop.walk[2] && stop.walk[2] - z < 4,
      "the whole crowd fits in the station forecourt");
    assert.ok(city.streetPaths.walk.edges.every(e => distanceToPath(spot.at, e) >= .65),
      "stationary riders leave entrances, sidewalks and the boarding edge clear");
    for (const other of spots.slice(0, i))
      assert.ok(other.path.legs.every(e => distanceToPath(spot.at, e) >= .65) &&
        spot.path.legs.every(e => distanceToPath(other.at, e) >= .65), "occupied places leave a way to every other rider");
  }
});

test("rail crowds fill distinct walkable places on the station side, then spill onto connected footways", () => {
  for (const build of [metropolisScene, neighborhoodScene]) {
    const city = build(canalMetropolis(2)), router = city.streetRouter;
    const stop = router.railLines[0].stops[0], scale = city.residentScale;
    const spots = Array.from({ length: 48 }, (_, index) => router.waitingPlace("train", stop, index));
    const near = spots.slice(0, 5);
    assert.ok(near.every(p => groundGap(p.at, stop.walk) < 6 * scale));
    for (const [i, spot] of spots.entries()) {
      assert.deepEqual(spot.path.legs[0].from, stop.walk);
      assert.ok(spot.path.at(1).at.every((v, k) => Math.abs(v - spot.at[k]) < 1e-8));
      assert.ok(groundGap(spot.at, stop.ride) > .8 * scale);
      assert.ok(spots.slice(0, i).every(other => groundGap(other.at, spot.at) >= .789 * scale));
      for (let j = 1; j < spot.path.legs.length; j++)
        assert.deepEqual(spot.path.legs[j].from, spot.path.legs[j - 1].to);
    }
  }
});

test("opposite visits and renamed services share one platform without moving a waiting passenger", () => {
  const project = canalMetropolis(2), router = metropolisScene(project).streetRouter;
  const [stop, far] = router.railLines[0].stops;
  const service = (board, alight) => ({ mode: "train", stops: [
    { id: board, path: [[0, ...stop.ride, 0]] }, { id: alight, path: [[0, ...far.ride, 0]] },
  ] });
  const world = {
    services: { outbound: service("A", "B"), inbound: service("A-return", "B-return") },
    routes: { out: { direction: "one_way", ride: { line: "outbound", board: "A", alight: "B" } },
      back: { direction: "one_way", ride: { line: "inbound", board: "A-return", alight: "B-return" } } },
    rules: { join: { do: [
      { action: "move", route: "out", agent: "brass", with: ["coil"] },
      { action: "move", route: "back", agent: "reed" },
    ] } },
  };
  const places = transitWaitingPlaces(world, router), spot = places("train", stop, "reed").at;
  assert.ok(groundGap(spot, places("train", stop, "brass").at) > .78);
  assert.ok(groundGap(spot, places("train", stop, "coil").at) > .78);
  const reopened = recordedWaitingPlaces({ ...project, worldFiles: { Simfile: JSON.stringify(world) } }, router);
  assert.deepEqual(reopened("train", stop, "reed").at, spot);
  const visit = (id, service, board) => ({ id, service, board, stage: "waiting" });
  const transit = { physicalStops: new Map([["outbound", new Map([["A", stop.id]])],
    ["inbound", new Map([["A-return", stop.id]])]]) };
  const ranks = waitingRiders([visit("reed", "inbound", "A-return"), visit("brass", "outbound", "A")], transit);
  assert.deepEqual([...ranks.values()], [0, 1]);
});
