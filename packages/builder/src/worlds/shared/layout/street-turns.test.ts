import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamGrid } from "../../../simulation/catalog/index.ts";
import { metropolisScene, neighborhoodScene } from "../../engines/street/layout/street-models.ts";
import { createStreetRouter } from "../../engines/street/layout/street-paths.ts";
import { sampledPath } from "./street-paths-graph.ts";
import type { Point3 } from "./street-turns.ts";
import { must } from "./layout-test-support.ts";

const difference = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const leg = (from: Point3, to: Point3, mode: string, surface: string) => ({
  from, to, surface, mode, length: Math.hypot(...from.map((v, i) => must(to[i]) - v)),
});

test("a car follows the pavement and eases through real metropolis corners", () => {
  const city = metropolisScene(amsterdamGrid(1, { layout: "metropolis" })), route = createStreetRouter(city);
  const path = must(route("home-de-vries", "zeedijk-press", "car")), drive = must(path.driveRange);
  const [l, r, n, f] = city.bounds;
  let last = drive.entry, metres = 0, turns = 0;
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
  assert.ok(turns >= 2);
  for (let step = drive.start + .035; step < drive.end; step += .035) {
    const next = path.atDistance(step), [x, , z] = next.at;
    assert.ok(x >= l && x <= r && z >= n && z <= f);
    assert.ok(must(city.blocks).every((b: { x: number; z: number; width: number; depth: number }) => Math.abs(x-b.x) >= b.width / 2 || Math.abs(z-b.z) >= b.depth / 2));
    assert.ok(difference(last.heading, next.heading) < .06, "the nose turns continuously");
    assert.ok(Math.hypot(next.at[0] - last.at[0], next.at[2] - last.at[2]) > .033, "steady distance along the curve");
    last = next;
  }
  assert.deepEqual(path.at(0).at, must(city.places.get("home-de-vries")).building.entrance);
  const entrance = must(city.places.get("zeedijk-press")).building.entrance;
  assert.ok(Math.hypot(...path.at(1).at.map((v, i) => v - must(entrance[i]))) < 1e-12);
});

test("real neighborhood U-turns are continuous and road routing remains cached", () => {
  const city = neighborhoodScene(amsterdamGrid(1, { layout: "metropolis" })), router = createStreetRouter(city);
  const path = must(router("home-de-vries", "zeedijk-press", "Car")), drive = must(path.driveRange);
  assert.equal(path, router("home-de-vries", "zeedijk-press", "Car"));
  const { start, end, entry, exit } = drive;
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
  const points: Point3[] = [[0,0,3], [0,0,1], [.4,0,1], [2,0,0], [5,0,0], [8,0,0], [8,0,1]];
  const path = must(sampledPath(points.slice(1).map((p,i) => {
    const foot = i === 0 || i === 5;
    return leg(must(points[i]), p, foot ? "walk" : "drive", foot ? "boarding" : i < 4 ? "parking" : "lane");
  })));
  const drive = must(path.driveRange);
  assert.deepEqual(drive.entry.at, points[1]);
  assert.deepEqual(drive.exit.at, points[5]);
  assert.equal(drive.entry.heading, 0);
  assert.equal(drive.exit.heading, 0);
  const { start, end } = drive;
  let previous = path.atDistance(start + .001);
  for (let d = start + .03; d < end; d += .03) {
    const pose = path.atDistance(d);
    assert.ok(difference(pose.heading, previous.heading) < .10);
    assert.ok(pose.at[2] >= -.00001 && pose.at[2] <= 1.00001);
    previous = pose;
  }
});
