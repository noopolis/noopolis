// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis, registryWorld } from "../../../../simulation/catalog/index.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { romanEmpireScene } from "../three/roman-empire-scene.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { sceneSubtree } from "@noopolis/model";
import { districtFootprints } from "./street-district-footprints.ts";
import { districtParcelGeometry } from "./street-district-loops.ts";
import { streetContext } from "../view/street-paths-context.ts";

function area(loop) {
  let total = 0;
  for (const [i, [x, z]] of loop.entries()) {
    const [nextX, nextZ] = loop[(i + 1) % loop.length];
    total += x * nextZ - z * nextX;
  }
  return total / 2;
}

function contains(shape, [x, z]) {
  let inside = false;
  for (const loop of shape.loops) {
    for (const [i, [a, b]] of loop.entries()) {
      const [c, d] = loop[(i + 1) % loop.length];
      if ((b > z) !== (d > z) && x < a + (z - b) * (c - a) / (d - b)) inside = !inside;
    }
  }
  return inside;
}

test("the boundary preserves every one of the 511 nonempty three-by-three block layouts", () => {
  for (let mask = 1; mask < 512; mask++) {
    const rectangles = [];
    for (let i = 0; i < 9; i++) if (mask & (1 << i)) {
      const x = i % 3, z = Math.floor(i / 3);
      rectangles.push([x, x + 1, z, z + 1]);
    }
    const shape = districtParcelGeometry(rectangles);
    assert.equal(shape.loops.reduce((sum, path) => sum + area(path), 0), rectangles.length);
    for (let i = 0; i < 9; i++)
      assert.equal(contains(shape, [i % 3 + .5, Math.floor(i / 3) + .5]), !!(mask & (1 << i)));
    assert.ok(contains(shape, shape.anchor));
    for (const path of shape.loops) {
      assert.ok(path.length >= 4);
      for (const [i, p] of path.entries()) {
        const prev = path[(i + path.length - 1) % path.length], next = path[(i + 1) % path.length];
        assert.ok((prev[0] === p[0]) !== (next[0] === p[0]), "every retained vertex is a turn");
      }
    }
  }
});

test("courtyards wind opposite their blocks, diagonal touches stay separate, and a label belongs to the main island", () => {
  const parcels = [];
  for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++)
    if (x !== 1 || z !== 1) parcels.push([x, x + 1, z, z + 1]);
  parcels.push([3, 4, 3, 4], [10, 12, 0, 1]);
  const shape = districtParcelGeometry(parcels);
  assert.deepEqual(shape.loops.map(area).sort((a, b) => a - b), [-1, 1, 2, 9]);
  assert.deepEqual(shape.labelBounds, [0, 3, 0, 3]);
  assert.deepEqual(shape.bounds, [0, 12, 0, 4]);
  assert.ok(!contains(shape, [1.5, 1.5]) && contains(shape, shape.anchor));
  assert.ok(shape.anchor.every(n => n > 0 && n < 3));
});

test("both street skins enclose only their own houses and workplaces, leave canal water open, and clear their actual roofs", () => {
  for (const [make, count] of [[metropolisScene, 11], [neighborhoodScene, 50]]) {
    const project = canalMetropolis(count), city = make(project), shapes = city.districtFootprints;
    assert.ok([...shapes.values()].some(shape => shape.loops.filter(loop => area(loop) > 0).length > 1));
    assert.equal(districtFootprints(city), shapes);
    const canal = city.canalX ?? city.channelX;
    const outside = city.bounds[0] - 2;
    for (const [id, district] of shapes) {
      assert.equal(district.name, city.districts.get(id).name);
      assert.ok(contains(district, district.anchor) && !contains(district, [outside, 0]));
      for (let z = city.bounds[2]; z < city.bounds[3]; z += .72) assert.ok(!contains(district, [canal, z]));
      let top = 0;
      for (const building of city.buildings.values()) {
        assert.equal(contains(district, [building.x, building.z]), building.district === id);
        if (building.district === id) top = Math.max(top, city.mesh.owners.get(building.id).max[1]);
      }
      assert.equal(district.roofY, top);
      assert.ok(district.groundY > .29 && district.groundY < .4);
    }
    const layout = cityLayout(project);
    if (make === neighborhoodScene) {
      const first = shapes.get(layout.blocks[0].district.id);
      const topStreet = city.streetPaths.roads.find(road => road.points.every(p => Math.abs(p[2] - (city.bounds[2] + 1.65)) < .00001));
      assert.ok(topStreet && Math.abs(first.bounds[2] - topStreet.points[0][2]) < .00001);
    }
    assert.equal(streetContext(project)().city.districtFootprints, undefined);
  }
});

test("a Roman town and its nested neighborhood follow their placed parcels while provinces keep their own map", () => {
  const project = registryWorld("society/roman-empire"), rome = project.teams.find(team => team.id === "rome");
  project.teams.push({ id: "forum-quarter", name: "Forum Quarter", parentId: rome.id, groupType: "Circle", mapSymbol: "district" });
  project.teams.find(team => team.id === "rome-household").parentId = "forum-quarter";
  const local = metropolisScene(sceneSubtree(project, rome, "metropolis", false));
  const region = romanEmpireScene(project), all = region.districtFootprints, town = all.get(rome.id);
  assert.ok(!all.has("latium") && !all.has("campania"));
  const source = local.districtFootprints.get("forum-quarter"), placed = all.get("forum-quarter");
  const marker = region.regions.get(rome.id), [l, r, n, f] = local.bounds;
  const dx = marker.x - (l + r) / 2, dz = marker.z - (n + f) / 2;
  assert.deepEqual(placed.loops, source.loops.map(loop => loop.map(([x, z]) => [x + dx, z + dz])));
  assert.deepEqual(placed.anchor, [source.anchor[0] + dx, source.anchor[1] + dz]);
  const home = region.buildings.get("@apartments/rome-household"), work = region.buildings.get("rome-workplace");
  assert.ok(contains(town, [home.x, home.z]) && contains(town, [work.x, work.z]));
  assert.ok(contains(placed, [home.x, home.z]) && !contains(placed, [work.x, work.z]));
  assert.equal(placed.roofY, region.mesh.owners.get(home.id).max[1]);
  assert.ok(Math.abs(placed.roofY - source.roofY - (placed.groundY - source.groundY)) < 1e-7);
  assert.ok(!contains(town, all.get("ostia").anchor));
  assert.equal(romanEmpireScene(project, false).districtFootprints, undefined);
});
