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
  const ground = horizon!.vertices, drawn = ground.read();
  ground.drop(); // As the renderer does once the GPU has it.
  const again = ground.read();
  assert.notEqual(again, drawn, "the page kept no copy");
  assert.ok(Buffer.from(again.buffer).equals(Buffer.from(drawn.buffer)), "the same ground comes back after a graphics reset");
  assert.ok(drawn.length > 10000, "horizon mesh has dense triangles");
  assert.ok(horizon!.reach > 6000, `horizon reach (${horizon!.reach}) spans full 10 km landscape`);
  let maxY = -Infinity;
  for (let i = 0; i + 9 < drawn.length; i += 10) {
    const y = drawn[i + 1]!;
    const nx = drawn[i + 7]!, ny = drawn[i + 8]!, nz = drawn[i + 9]!;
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
  assert.deepEqual(next.value!.vertices.read(), buildHorizonDraw(base)!.vertices.read());
});

test("Pompeii horizon keeps a uniform land surface around city walls and aligns suburban roads without dipping underground", () => {
  const map = cityMap("pompeii"), hz = map.horizon!;
  const draw = buildHorizonDraw(map)!;
  const v = draw.vertices.read(), s = draw.structures!;
  const [x0, x1, z0, z1] = hz.bounds, [ml, mr, mn, mf] = map.bounds;
  const dx = (x1 - x0) / (hz.cols - 1), dz = (z1 - z0) / (hz.rows - 1);
  const triAt = (x: number, z: number): { y: number; code: number } => {
    const col = Math.max(0, Math.min(hz.cols - 2, Math.floor((x - x0) / dx)));
    const row = Math.max(0, Math.min(hz.rows - 2, Math.floor((z - z0) / dz)));
    const off = (row * (hz.cols - 1) + col) * 6 * 10;
    for (const i of [off, off + 30]) {
      const a = i, b = i + 10, c = i + 20;
      const w = (p: number, q: number): number => (v[p]! - x) * (v[q + 2]! - z) - (v[q]! - x) * (v[p + 2]! - z);
      const wa = w(b, c), wb = w(c, a), wc = w(a, b), sum = wa + wb + wc;
      if (Math.min(wa / sum, wb / sum, wc / sum) >= -1e-4) {
        return { y: (wa * v[a + 1]! + wb * v[b + 1]! + wc * v[c + 1]!) / sum, code: v[c + 6]! };
      }
    }
    throw new Error(`no triangle at ${x},${z}`);
  };
  // No coarse flat-code sawtooth along the countryside border outside the walls.
  const codes = new Set<number>();
  for (let z = mf + 5; z <= mf + 120; z += 15) {
    for (let x = ml + 20; x <= mr - 20; x += 25) codes.add(triAt(x, z).code);
  }
  assert.deepEqual([...codes], [0], "countryside border outside city bounds keeps one smooth land surface code");

  // Every extra-mural carriageway vertex outside map.bounds stays above the triangulated horizon, and every gate road joins its map way.
  const gateExits = map.ways.flatMap((way) => {
    const pts = [way.points[0]!, way.points[way.points.length - 1]!];
    return pts.filter(([x, z]) => Math.abs(x - ml) < 1 || Math.abs(x - mr) < 1 || Math.abs(z - mn) < 1 || Math.abs(z - mf) < 1)
      .map((pt) => ({ pt, halfW: (way.width ?? 3) * 0.5 }));
  });
  assert.ok(gateExits.length >= 7, "Pompeii map carries all seven gate road exits");
  const minDist = gateExits.map(() => Infinity);
  let roadVerts = 0, dips = 0;
  for (let i = 0; i + 5 < s.length; i += 6) {
    const x = s[i]!, y = s[i + 1]!, z = s[i + 2]!, r = s[i + 3]!, g = s[i + 4]!, b = s[i + 5]!;
    if (Math.abs(r - 0x64 / 255) >= 0.01 || Math.abs(g - 0x60 / 255) >= 0.01 || Math.abs(b - 0x5c / 255) >= 0.01) continue;
    roadVerts++;
    for (let e = 0; e < gateExits.length; e++) {
      const [ex, ez] = gateExits[e]!.pt;
      const d = Math.hypot(x - ex, z - ez);
      if (d < minDist[e]!) minDist[e] = d;
    }
    if (x < ml || x > mr || z < mn || z > mf) {
      if (y < triAt(x, z).y) dips++;
    }
  }
  assert.ok(roadVerts > 1000, "horizon includes subdivided suburban road carriageways");
  assert.equal(dips, 0, "no suburban road carriageway vertex dips below the triangulated horizon");
  for (let e = 0; e < gateExits.length; e++) {
    assert.ok(minDist[e]! <= gateExits[e]!.halfW + 0.25, `gate exit ${e} aligned with suburban road (dist ${minDist[e]})`);
  }
});
