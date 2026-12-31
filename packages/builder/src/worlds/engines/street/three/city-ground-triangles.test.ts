// The lookup of the drawn ground against a slow reference that tries every triangle: the same number for every point, to the last bit.
import assert from "node:assert/strict";
import { test } from "vitest";
import { finishSteps } from "../../../core/index.ts";
import { groundSurfaceY } from "../layout/city-ground-level.ts";
import { cityMap, loadCityMap, type CityMap } from "../layout/city-map-data.ts";
import { BackdropIndex, GROUND_TILE } from "./city-backdrop-index.ts";
import { drawGroundInSteps } from "./city-ground.ts";
import { Layer } from "./city-ground-layers.ts";
import { attachGroundTriangles, buildTileGrid } from "./city-ground-triangles.ts";

interface Tile { readonly ground: Float32Array; readonly layers: number[] }
const WHOLE = 4;
const random = (seed: number) => (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

/** The triangles of a tile that count, and the corner its whole cells start from. */
function trianglesOf({ ground, layers }: Tile) {
  const stride = ground.length / layers.at(-1)!, list: number[][] = [];
  for (let layer = 0; layer < Math.min(Layer.paint, layers.length - 1); layer++) if (layer !== Layer.water)
    for (let i = layers[layer]!; i + 2 < layers[layer + 1]!; i += 3) {
      const t = [0, 1, 2].flatMap((k) => [...ground.subarray((i + k) * stride, (i + k) * stride + 3)]) as number[];
      const d = (t[5]! - t[8]!) * (t[0]! - t[6]!) + (t[6]! - t[3]!) * (t[2]! - t[8]!);
      if (Math.abs(d) >= 1e-12) list.push([...t, Math.fround(1 / d)]);
    }
  const side = (k: number, of: (...n: number[]) => number): number => list.reduce((m, t) => of(m, t[k]!, t[k + 3]!, t[k + 6]!), of === Math.min ? Infinity : -Infinity);
  return { list, minX: side(0, Math.min), maxX: side(0, Math.max), minZ: side(2, Math.min), maxZ: side(2, Math.max) };
}
type Known = ReturnType<typeof trianglesOf>;

/** The highest triangle under a point, every one tried. One counts within the whole cells its box touches, a hair over its edges too. */
function slow({ list, minX, maxX, minZ, maxZ }: Known, x: number, z: number): number {
  if (x < minX - 1e-4 || x > maxX + 1e-4 || z < minZ - 1e-4 || z > maxZ + 1e-4) return -Infinity;
  const cell = (v: number, from: number, to: number): number => Math.max(0, Math.min(Math.floor((to - from) / WHOLE), Math.floor((v - from) / WHOLE)));
  const gx = cell(x, minX, maxX), gz = cell(z, minZ, maxZ);
  let best = -Infinity;
  for (const [ax, ay, az, bx, by, bz, cx, cy, cz, inv] of list as [number, number, number, number, number, number, number, number, number, number][]) {
    if (gx < cell(Math.min(ax, bx, cx), minX, maxX) || gx > cell(Math.max(ax, bx, cx), minX, maxX)
      || gz < cell(Math.min(az, bz, cz), minZ, maxZ) || gz > cell(Math.max(az, bz, cz), minZ, maxZ)) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) * inv, w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) * inv;
    if (u < -1e-5 || u > 1 + 1e-5 || w < -1e-5 || u + w > 1 + 1e-5) continue;
    best = Math.max(best, u * ay + w * by + (1 - u - w) * cy);
  }
  return best;
}

/** One layer of land made of these triangles, nine numbers each. */
const tileOf = (corners: readonly number[]): Tile => ({ ground: Float32Array.from(corners), layers: [0, corners.length / 3] });
/** A town of ground tiles in one row, and how often each is built. */
function town(tiles: readonly Tile[]) {
  const map = { hasTerrain: true } as unknown as CityMap, built: number[] = [], state = { streaming: false }, known = tiles.map(trianglesOf);
  const index = {
    left: 0, near: 0, detail: {}, ground: new Map(tiles.map((_, i) => [i, {}])), keyAt: (_: number, col: number, row: number) => row * tiles.length + col,
    groundBoxes: new Map(known.map((k, i) => [i, [k.minX, k.maxX, k.minZ, k.maxZ]])),
  } as unknown as BackdropIndex;
  const attach = () => attachGroundTriangles(map, index, function* (key) { built.push(key); yield; return tiles[key]; }, () => state.streaming);
  return { map, built, state, attach, slow: (x: number, z: number) => { const y = Math.max(...known.map((k) => slow(k, x, z))); return Number.isFinite(y) ? y : undefined; } };
}

/** Sheets over each other, long thin strips, slivers and large triangles, some across the border to the next tile. */
function mixed(seed: number, left: number): Tile {
  const next = random(seed), out: number[] = [];
  for (let i = 0; i < 420; i++) {
    const size = [.4, 3, 12, 60][i % 4]!, x = left + next() * GROUND_TILE, z = next() * GROUND_TILE, thin = i % 7 ? 1 : 1e-4;
    for (let k = 0; k < 3; k++) out.push(x + (next() - .5) * size, next() * 3, z + (next() - .5) * size * thin);
  }
  // Paving on whole numbers: its edges and corners lie on the borders of the cells.
  for (let x = 0; x < 24; x += 2) for (let z = 0; z < 24; z += 2)
    out.push(left + x, 5, z, left + x + 2, 5.5, z, left + x, 6, z + 2, left + x + 2, 5.5, z, left + x + 2, 7, z + 2, left + x, 6, z + 2);
  return tileOf(out);
}

test("inside, on every edge and corner and a hair beside them, the ground is the one of the slow reference", () => {
  const tiles = [mixed(3, 0), mixed(11, GROUND_TILE)], { map, slow, attach } = town(tiles), near = attach(), next = random(5);
  let hits = 0, stacked = 0;
  const same = (x: number, z: number): void => {
    const y = slow(x, z);
    assert.ok(Object.is(near.sample(x, z), y), `at ${x}, ${z}: ${near.sample(x, z)} for ${y}`);
    if (y !== undefined) { hits++; assert.equal(groundSurfaceY(map, x, z), y); }
  };
  for (let i = 0; i < 4000; i++) same(next() * 2.1 * GROUND_TILE - 5, next() * GROUND_TILE);
  for (const { ground } of tiles) for (let i = 0; i < ground.length; i += 9) {
    const at = (k: number): [number, number] => [ground[i + 3 * (k % 3)]!, ground[i + 3 * (k % 3) + 2]!];
    for (let k = 0; k < 3; k++) {
      const [ax, az] = at(k), [bx, bz] = at(k + 1), t = next();
      for (const [x, z] of [[ax, az], [(ax + bx) / 2, (az + bz) / 2], [ax + (bx - ax) * t, az + (bz - az) * t]] as const)
        for (const [dx, dz] of [[0, 0], [1e-6, 0], [-1e-6, 0], [0, 1e-5], [0, -1e-5]] as const) same(x + dx, z + dz);
    }
    stacked++;
  }
  assert.ok(hits > 10_000 && stacked > 1000, `${hits} points on the ground`);
}, 30_000);

test("a hair over an edge counts in the next small cell, and not in the next whole one, as it always did", () => {
  const corner = [0, 0, 0, .1, 0, 0, 0, 0, .1], hair = 3e-4;
  for (const [edge, counts] of [[2, true], [4, false]] as const) for (const turned of [false, true]) {
    const large = [edge, 1, 1, edge + 60, 1, 1, edge, 1, 61], at = turned ? [1, 0] : [0, 1];
    const tile = tileOf([...corner, ...large].map((_, i, all) => i % 3 === 1 ? all[i]! : all[i - i % 3 + 2 * at[i % 3 ? 1 : 0]!]!)), { slow, attach } = town([tile]), near = attach();
    const [x, z] = turned ? [20, edge - hair] : [edge - hair, 20];
    assert.equal(slow(x, z) !== undefined, counts);
    assert.ok(Object.is(near.sample(x, z), slow(x, z)), `${x}, ${z}: ${near.sample(x, z)}`);
  }
});

test("a crowded street costs few triangles a height and no more memory than whole cells did", () => {
  // Paving a third of a cell wide, seventy triangles and more in a whole one.
  const out: number[] = [];
  for (let x = 0; x < 48; x += .65) for (let z = 0; z < 48; z += .65) out.push(x, 0, z, x + .65, 0, z, x, 0, z + .65, x + .65, 0, z, x + .65, 0, z + .65, x, 0, z + .65);
  const { ground, layers } = tileOf(out), grid = buildTileGrid(ground, layers)!, cells = [...grid.offsets].slice(1).map((end, i) => end - grid.offsets[i]!);
  // A small cell is two units wide: at most five squares of two triangles fit across it each way.
  assert.ok(Math.max(...cells) <= 50, `${Math.max(...cells)} triangles in the fullest cell`);
  const count = out.length / 9, whole = count * 40 + 4 * Math.ceil(48 / WHOLE) ** 2;
  assert.ok(grid.tris.byteLength + grid.indices.byteLength + grid.offsets.byteLength < whole + 4 * count, "the bytes that stay");
});

test("a tile of more triangles than a small number can count keeps them all", () => {
  const out: number[] = [];
  for (let i = 0; i < 70_000; i++) { const x = (i % 280) * .5, z = Math.floor(i / 280) * .5; out.push(x, i, z, x + .4, i, z, x, i, z + .4); }
  const { attach } = town([tileOf(out)]), near = attach();
  for (const i of [0, 65_535, 65_536, 69_999]) assert.ok(Math.abs(near.sample((i % 280) * .5 + .1, Math.floor(i / 280) * .5 + .1)! - i) < .01, String(i));
});

test("tiles that come, go and come again, and another city, change no height", () => {
  const tiles = [mixed(3, 0), mixed(11, GROUND_TILE)], one = town(tiles), near = one.attach(), points = Array.from({ length: 300 }, (_, i) => [i * 1.27, (i * 7.3) % GROUND_TILE] as const);
  one.state.streaming = true;
  for (const [x, z] of points) assert.equal(near.sample(x, z), undefined, "a tile not there yet is not built in the middle of a picture");
  near.ingest(0, 0, tiles[0]!.ground, tiles[0]!.layers);
  const first = points.map(([x, z]) => near.sample(x, z));
  near.ingest(1, 0, tiles[1]!.ground, tiles[1]!.layers);
  const both = points.map(([x, z]) => near.sample(x, z));
  assert.deepEqual(both, points.map(([x, z]) => one.slow(x, z)));
  assert.notDeepEqual(first, both);
  near.ingest(0, 0, tiles[0]!.ground, tiles[0]!.layers);
  assert.deepEqual(points.map(([x, z]) => near.sample(x, z)), both, "a tile drawn again");
  const other = town([mixed(23, 0)]), there = other.attach();
  for (const [x, z] of points) assert.ok(Object.is(there.sample(x, z), other.slow(x, z)));
  assert.deepEqual(points.map(([x, z]) => near.sample(x, z)), points.map(() => undefined), "the city left holds nothing");
  one.state.streaming = false;
  const back = one.attach();
  assert.deepEqual(points.map(([x, z]) => back.sample(x, z)), both, "the first city again");
  assert.deepEqual(one.built, [0, 1], "each tile built once");
});

test("round the Colosseum the drawn ground of Rome is the one of the slow reference", async () => {
  await loadCityMap("rome");
  const map = cityMap("rome"), index = new BackdropIndex(map, new Set(), true);
  while (!index.prepare());
  const made = new Map<number, Known>(), next = random(9);
  const near = attachGroundTriangles(map, index, function* (key) {
    const drawn = finishSteps(drawGroundInSteps(map, index.detail!, index.ground.get(key)!, index.coverAt)) as Tile;
    yield;
    made.set(key, trianglesOf(drawn));
    return drawn;
  }, () => false);
  let hits = 0;
  for (let i = 0; i < 500; i++) {
    const x = 185 + (next() - .5) * 60, z = 92 + (next() - .5) * 60, y = near.sample(x, z);
    let best = -Infinity;
    for (const [key, known] of made) {
      const [l, r, n, f] = index.groundBoxes.get(key)!;
      if (x >= l - 1.5 && x <= r + 1.5 && z >= n - 1.5 && z <= f + 1.5) best = Math.max(best, slow(known, x, z));
    }
    assert.ok(Object.is(y, Number.isFinite(best) ? best : undefined), `at ${x}, ${z}`);
    if (y !== undefined) hits++;
  }
  assert.ok(hits > 400, `${hits} points on the ground`);
}, 30_000);
