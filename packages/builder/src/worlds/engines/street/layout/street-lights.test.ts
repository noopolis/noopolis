// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { canalMetropolis, registryWorld } from "../../../../simulation/catalog/index.ts";
import { romanEmpireScene } from "../three/roman-empire-scene.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { upperGround } from "./street-light-surfaces.ts";
import { streetLampPools } from "./street-lights.ts";
import { composeStreetNetwork, streetNetwork } from "./street-network.ts";
import { createStreetRouter } from "../three/street-paths.ts";

const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
function separation(p, e) {
  const dx = e.to[0] - e.from[0], dz = e.to[2] - e.from[2], length = dx * dx + dz * dz;
  const t = length ? Math.max(0, Math.min(1, ((p[0] - e.from[0]) * dx + (p[2] - e.from[2]) * dz) / length)) : 0;
  return Math.hypot(p[0] - e.from[0] - t * dx, p[2] - e.from[2] - t * dz);
}

test("modern posts and Roman oil lamps stand beside sidewalk crossings, outside all walking and bus paths", () => {
  for (const scene of [metropolisScene, neighborhoodScene]) for (const era of ["modern", "roman"]) {
    const project = canalMetropolis(2);
    project.cityArchitecture = era;
    const city = scene(project), paths = city.streetPaths, lamps = paths.lamps;
    assert.ok(lamps.length >= 2);
    assert.ok(lamps.some(l => paths.walk.edges.some(e => e.surface === "crossing" && separation(l.center, e) < l.radius)));
    for (const l of lamps) {
      assert.equal(l.era, era);
      assert.ok(paths.walk.edges.every(e => separation(l.base, e) > (e.surface === "crossing" ? 1 : .35)));
      assert.ok(paths.road.edges.every(e => separation(l.base, e) > .7 * city.residentScale));
      assert.ok(city.mesh.faces.some(f => f.paint.emissive && f.points.some(p => distance(p, l.emission) < .33 * city.residentScale)));
      const ground = upperGround(l.surfaces, l.base[0], l.base[2]);
      assert.ok(Math.abs(l.ground - ground.y - ground.dx * l.base[0] - ground.dz * l.base[2]) < .00001);
    }
    for (const line of createStreetRouter(city).busLines) for (const stop of line.stops) {
      for (let i = 0; i <= 80; i++) {
        const { at, heading } = stop.path.at(i / 80);
        for (const lamp of lamps) {
          const dx = lamp.base[0] - at[0], dz = lamp.base[2] - at[2];
          const along = Math.abs(dx * Math.cos(heading) + dz * Math.sin(heading));
          const across = Math.abs(dz * Math.cos(heading) - dx * Math.sin(heading));
          assert.ok(along > 2.3 * city.residentScale || across > .79 * city.residentScale);
        }
      }
    }
  }
});

test("each warm gradient follows the uppermost pavement and responds only to observed darkness", () => {
  const city = metropolisScene(canalMetropolis(3));
  const sample = streetLampPools(city);
  assert.equal(streetLampPools(city), sample);
  assert.equal(sample().count, 0);
  assert.equal(sample({ light: 1 }).count, 0);
  const dusk = sample({ light: .51 }), revision = dusk.revision, earlier = dusk.data.slice();
  const night = sample({ light: 0 });
  assert.strictEqual(night, dusk);
  assert.equal(night.revision, revision + 1);
  assert.strictEqual(sample({ light: .01 }), night);
  assert.equal(night.revision, revision + 1);
  assert.equal(night.data.length, night.count * 7);
  assert.ok(night.count > 0);
  let peak = 0, faint = false;
  for (let i = 0; i < night.data.length; i += 7) {
    assert.ok(night.data[i + 3] > night.data[i + 5]);
    const alpha = night.data[i + 6];
    assert.ok(earlier[i + 6] <= alpha);
    peak = Math.max(peak, alpha);
    if (alpha > .01 && alpha < .08) faint = true;
  }
  assert.ok(peak > .42 && faint);
  for (const lamp of city.streetPaths.lamps) {
    const { data } = streetLampPools({ streetPaths: { lamps: [lamp] } })({ light: 0 });
    for (let i = 0; i < data.length; i += 21) {
      const [x, y, z] = [0, 1, 2].map(k => (data[i + k] + data[i + 7 + k] + data[i + 14 + k]) / 3);
      const top = upperGround(lamp.surfaces, x, z);
      assert.ok(top?.pavement);
      assert.ok(Math.abs(top.y + top.dx * x + top.dz * z + .003 - y) < .005);
    }
  }
});

test("nested cities transform every pool, emission height and radius into the same space as their street mesh", () => {
  const child = neighborhoodScene(canalMetropolis(1)), region = streetNetwork(), world = streetNetwork();
  const place = ([x, y, z]) => [25 - 2 * z, 3 + 2 * y, 11 + 2 * x], offset = ([x, y, z]) => [x + 6, y + 7, z - 9];
  composeStreetNetwork(region, child.streetPaths, "town", place);
  composeStreetNetwork(world, region, "province", offset);
  assert.equal(world.lamps.length, child.streetPaths.lamps.length);
  for (let i = 0; i < world.lamps.length; i++) {
    const lamp = world.lamps[i], source = child.streetPaths.lamps[i];
    assert.equal(lamp.id, "province/town/" + source.id);
    assert.deepEqual(lamp.base, offset(place(source.base)));
    assert.deepEqual(lamp.emission, offset(place(source.emission)));
    assert.ok(Math.abs(lamp.radius - 2 * source.radius) < .00001);
  }
  const a = streetLampPools(child)({ light: 0 }), b = streetLampPools({ streetPaths: world })({ light: 0 });
  assert.equal(a.count, b.count);
  for (let i = 0; i < a.data.length; i += 7)
    assert.ok(distance(offset(place([...a.data.slice(i, i + 3)])), [...b.data.slice(i, i + 3)]) < .0001);
  const empire = romanEmpireScene(registryWorld("society/roman-empire"));
  assert.ok(empire.streetPaths.lamps.length > 2 && empire.streetPaths.lamps.every(l => l.era === "roman"));
});
