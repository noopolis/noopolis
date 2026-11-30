// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis } from "../../../simulation/catalog/index.ts";
import { metropolisScene, neighborhoodScene } from "../../engines/street/three/street-models.ts";
import { createStreetRouter } from "../../engines/street/three/street-paths.ts";
import { sampledPath } from "./street-paths-graph.ts";

const difference = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const leg = (from, to, mode, surface) => ({
  from, to, surface, mode, length: Math.hypot(...from.map((v, i) => to[i] - v)),
});

test("a car follows the pavement and eases through four real Canal Metropolis corners", () => {
  const city = metropolisScene(canalMetropolis(1)), route = createStreetRouter(city);
  const path = route("home-alder", "lockside-works", "car");
  const [l, r, n, f] = city.bounds;
  let last = path.driveRange.entry, metres = 0, turns = 0;
  for (const part of path.legs) {
    if (part.surface === "junction") {
      turns++;
      const enter = path.atDistance(metres - .001), exit = path.atDistance(metres + part.length + .001);
      assert.ok(difference(enter.heading, exit.heading) > 1.5);
      assert.ok(difference(enter.heading, path.atDistance(metres + .001).heading) < .01);
      assert.ok(difference(exit.heading, path.atDistance(metres + part.length - .001).heading) < .01);
    }
    metres += part.length;
  }
  assert.equal(turns, 4);
  for (let step = path.driveRange.start + .035; step < path.driveRange.end; step += .035) {
    const next = path.atDistance(step), [x, , z] = next.at;
    assert.ok(x >= l && x <= r && z >= n && z <= f);
    assert.ok(city.blocks.every(b => Math.abs(x-b.x) >= b.width / 2 || Math.abs(z-b.z) >= b.depth / 2));
    assert.ok(difference(last.heading, next.heading) < .06, "the nose turns continuously");
    assert.ok(Math.hypot(next.at[0] - last.at[0], next.at[2] - last.at[2]) > .033, "steady distance along the curve");
    last = next;
  }
  assert.deepEqual(path.at(0).at, city.places.get("home-alder").building.entrance);
  assert.deepEqual(path.at(1).at, city.places.get("lockside-works").building.entrance);
});

test("real neighborhood U-turns are continuous and road routing remains cached", () => {
  const city = neighborhoodScene(canalMetropolis(1)), router = createStreetRouter(city);
  const path = router("home-alder", "lockside-works", "Car");
  assert.equal(path, router("home-alder", "lockside-works", "Car"));
  const { start, end, entry, exit } = path.driveRange;
  assert.ok(start > 0 && end < path.length);
  assert.equal(entry.mode, "drive");
  assert.equal(exit.mode, "drive");
  let previous = path.atDistance(start + .001);
  for (let d = start + .03; d < end; d += .03) {
    const p = path.atDistance(d);
    assert.ok(difference(p.heading, previous.heading) < .12);
    previous = p;
  }
  assert.equal(path.at(0).mode, "walk");
  assert.equal(path.at(1).mode, "walk");
});

test("a parked car keeps its exact endpoints and lane heading while merging from the curb", () => {
  const points = [[0,0,3], [0,0,1], [.4,0,1], [2,0,0], [5,0,0], [8,0,0], [8,0,1]];
  const path = sampledPath(points.slice(1).map((p,i) => {
    const foot = i === 0 || i === 5;
    return leg(points[i], p, foot ? "walk" : "drive", foot ? "boarding" : i < 4 ? "parking" : "lane");
  }));
  assert.deepEqual(path.driveRange.entry.at, points[1]);
  assert.deepEqual(path.driveRange.exit.at, points[5]);
  assert.equal(path.driveRange.entry.heading, 0);
  assert.equal(path.driveRange.exit.heading, 0);
  const { start, end } = path.driveRange;
  let previous = path.atDistance(start + .001);
  for (let d = start + .03; d < end; d += .03) {
    const pose = path.atDistance(d);
    assert.ok(difference(pose.heading, previous.heading) < .10);
    assert.ok(pose.at[2] >= -.00001 && pose.at[2] <= 1.00001);
    previous = pose;
  }
});
