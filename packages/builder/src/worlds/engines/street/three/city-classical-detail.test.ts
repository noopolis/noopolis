// Unit tests for generic classical streetscape details (public fountains, shop counters, painted signs)
// and far regional horizon mesh building.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { WAY_Y } from "../layout/city-map-levels.ts";
import { plainHorizon } from "./city-range.ts";
import { buildHorizonDraw, buildHorizonDrawInSteps } from "./city-backdrop-horizon.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawClassicalStreetscapeDetail } from "./city-classical-detail.ts";
import { DetailIndex } from "./city-detail-index.ts";

test("classical streetscape detail emits fountains, counters and painted signs seated on DEM terrain", () => {
  const map = cityMap("pompeii");
  const index = new DetailIndex(map);
  const sink = new BackdropSink(1 << 14);
  for (let r = 0; r < index.rows; r++) {
    for (let c = 0; c < index.columns; c++) drawClassicalStreetscapeDetail(sink, index, index.items(c, r));
  }
  const verts = sink.result();
  assert.ok(verts.length > 6000, `emits rich street detail geometry (got ${verts.length} floats)`);
  let belowTerrain = 0;
  for (let i = 0; i + 5 < verts.length; i += 6) {
    const x = verts[i]!, y = verts[i + 1]!, z = verts[i + 2]!;
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), "finite vertex coordinates");
    const minY = WAY_Y + map.groundOffset(x, z) - 0.05;
    if (y < minY) belowTerrain++;
  }
  assert.equal(belowTerrain, 0, "every classical street detail vertex sits above DEM terrain");
});

test("buildHorizonDraw produces finite 10-float terrain vertices and unit normals outside city bounds", () => {
  const map = cityMap("pompeii");
  const horizon = buildHorizonDraw(map);
  assert.ok(horizon, "horizon built for Pompeii");
  assert.ok(horizon!.vertices.length > 10000, "horizon mesh has dense triangles");
  assert.ok(horizon!.reach > 6000, `horizon reach (${horizon!.reach}) spans full 10 km landscape`);
  let maxY = -Infinity;
  for (let i = 0; i + 9 < horizon!.vertices.length; i += 10) {
    const y = horizon!.vertices[i + 1]!;
    const nx = horizon!.vertices[i + 7]!, ny = horizon!.vertices[i + 8]!, nz = horizon!.vertices[i + 9]!;
    if (y > maxY) maxY = y;
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-4, "smooth unit normal");
    assert.ok(ny > 0, "normal points upward");
  }
  assert.ok(maxY > 750, `horizon summit reaches ~1,900 m ASL (${(maxY * 2.4).toFixed(0)} m)`);
  assert.ok(horizon!.structures && horizon!.structures.length > 6000, "horizon includes countryside roads, villas, tombs, port and vine rows");
  for (let i = 0; i + 5 < horizon!.structures!.length; i += 6) {
    assert.ok(Number.isFinite(horizon!.structures![i]!) && Number.isFinite(horizon!.structures![i + 1]!) && Number.isFinite(horizon!.structures![i + 2]!),
      "finite horizon structure vertex");
  }
});

test("buildHorizonDrawInSteps yields across grid bands and caches the exact horizon payload", () => {
  const base = cityMap("pompeii");
  // Fresh wrapper map with the same horizon/terrain accessors so the WeakMap cache starts cold.
  const fresh = Object.create(base) as typeof base;
  const steps = buildHorizonDrawInSteps(fresh);
  let yields = 0;
  let next = steps.next();
  while (!next.done) {
    yields++;
    next = steps.next();
  }
  assert.ok(next.value, "horizon built");
  assert.ok(yields >= 8, `expected multiple yielded steps (got ${yields})`);
  assert.equal(buildHorizonDraw(fresh), next.value, "subsequent calls reuse the cached horizon payload");
  const plain = buildHorizonDraw(fresh, plainHorizon(fresh.bounds));
  assert.ok(plain && plain.vertices.length < next.value.vertices.length);
  assert.equal(buildHorizonDraw(fresh), next.value, "alternate surveys leave the cached survey intact");
  assert.deepEqual(next.value!.vertices, buildHorizonDraw(base)!.vertices);
});
