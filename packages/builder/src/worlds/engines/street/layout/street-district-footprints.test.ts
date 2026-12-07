import assert from "node:assert/strict";
import { test } from "vitest";
import { gridSociety } from "../../../../simulation/catalog/index.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import { sceneSubtree } from "@noopolis/model";
import type { Team } from "@noopolis/model";
import { districtFootprints } from "./street-district-footprints.ts";
import type { FootprintCity } from "./street-district-footprints.ts";
import { districtParcelGeometry } from "./street-district-loops.ts";
import type { Rectangle } from "./street-district-loops.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";
import { streetContext } from "./street-paths-context.ts";

function area(loop: Point2[]): number {
  let total = 0;
  for (const [i, [x, z]] of loop.entries()) {
    const [nextX, nextZ] = must(loop[(i + 1) % loop.length]);
    total += x * nextZ - z * nextX;
  }
  return total / 2;
}

function contains(shape: { loops: Point2[][] }, [x, z]: Point2): boolean {
  let inside = false;
  for (const loop of shape.loops) {
    for (const [i, [a, b]] of loop.entries()) {
      const [c, d] = must(loop[(i + 1) % loop.length]);
      if ((b > z) !== (d > z) && x < a + (z - b) * (c - a) / (d - b)) inside = !inside;
    }
  }
  return inside;
}

test("the boundary preserves every one of the 511 nonempty three-by-three block layouts", () => {
  for (let mask = 1; mask < 512; mask++) {
    const rectangles: Rectangle[] = [];
    for (let i = 0; i < 9; i++) if (mask & (1 << i)) {
      const x = i % 3, z = Math.floor(i / 3);
      rectangles.push([x, x + 1, z, z + 1]);
    }
    const shape = must(districtParcelGeometry(rectangles));
    assert.equal(shape.loops.reduce((sum, path) => sum + area(path), 0), rectangles.length);
    for (let i = 0; i < 9; i++)
      assert.equal(contains(shape, [i % 3 + .5, Math.floor(i / 3) + .5]), !!(mask & (1 << i)));
    assert.ok(contains(shape, shape.anchor));
    for (const path of shape.loops) {
      assert.ok(path.length >= 4);
      for (const [i, p] of path.entries()) {
        const prev = must(path[(i + path.length - 1) % path.length]), next = must(path[(i + 1) % path.length]);
        assert.ok((prev[0] === p[0]) !== (next[0] === p[0]), "every retained vertex is a turn");
      }
    }
  }
});

test("courtyards wind opposite their blocks, diagonal touches stay separate, and a label belongs to the main island", () => {
  const parcels: Rectangle[] = [];
  for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++)
    if (x !== 1 || z !== 1) parcels.push([x, x + 1, z, z + 1]);
  parcels.push([3, 4, 3, 4], [10, 12, 0, 1]);
  const shape = must(districtParcelGeometry(parcels));
  assert.deepEqual(shape.loops.map(area).sort((a, b) => a - b), [-1, 1, 2, 9]);
  assert.deepEqual(shape.labelBounds, [0, 3, 0, 3]);
  assert.deepEqual(shape.bounds, [0, 12, 0, 4]);
  assert.ok(!contains(shape, [1.5, 1.5]) && contains(shape, shape.anchor));
  assert.ok(shape.anchor.every(n => n > 0 && n < 3));
});

test("both street skins enclose only their own houses and workplaces, leave canal water open, and clear their actual roofs", () => {
  const skins: [typeof metropolisScene, number][] = [[metropolisScene, 12], [neighborhoodScene, 20]];
  for (const [make, count] of skins) {
    const project = gridSociety(count, { layout: "metropolis" }), city = make(project), shapes = must(city.districtFootprints);
    assert.ok([...shapes.values()].some((shape: { loops: Point2[][] }) => shape.loops.filter(loop => area(loop) > 0).length > 1));
    assert.equal(districtFootprints(city as FootprintCity), shapes);
    const canal = must(city.canalX ?? city.channelX);
    const outside = city.bounds[0] - 2;
    for (const [id, district] of shapes) {
      assert.equal(district.name, must(city.districts.get(id)).name);
      assert.ok(contains(district, district.anchor) && !contains(district, [outside, 0]));
      for (let z = city.bounds[2]; z < city.bounds[3]; z += .72) assert.ok(!contains(district, [canal, z]));
      let top = 0;
      for (const building of must(city.buildings).values()) {
        assert.equal(contains(district, [building.x, building.z]), building.district === id);
        if (building.district === id) top = Math.max(top, must(must(city.mesh.owners.get(building.id)).max[1]));
      }
      assert.equal(district.roofY, top);
      assert.ok(district.groundY > .29 && district.groundY < .4);
    }
    const layout = cityLayout(project);
    if (make === neighborhoodScene) {
      const first = must(shapes.get(must(layout.blocks[0]).district.id));
      const topStreet = must(city.streetPaths).roads.find((road: { points: Point3[] }) => road.points.every(p => Math.abs(p[2] - (city.bounds[2] + 1.65)) < .00001));
      assert.ok(topStreet && Math.abs(first.bounds[2] - must(topStreet.points[0])[2]) < .00001);
    }
    assert.equal(must(streetContext(project)()).city.districtFootprints, undefined);
  }
});
