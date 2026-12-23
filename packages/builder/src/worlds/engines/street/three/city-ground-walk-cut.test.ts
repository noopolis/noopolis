// The streets of a hilly ancient city: no raised walk lies over a roadway and the hill never stands over the paving.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { BackdropIndex, GROUND_TILE } from "./city-backdrop-index.ts";
import { GroundSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { drawGround } from "./city-ground.ts";
import { groundPalette, Layer, LAYERS } from "./city-ground-layers.ts";
import { cutWalksInSteps, RoadCover } from "./city-ground-walk-cut.ts";
import { surfaceOf, terrainGroundFloats as stride } from "../../../shared/three/index.ts";

const STONE: Rgb = [1, 1, 1];

test("a walk is cut away where a carriageway crosses it, and one that only touches the kerb stays whole", () => {
  const sink = new GroundSink(LAYERS), roads = new RoadCover();
  // A walk 10 long and 1 wide, a street 2 wide straight across it, another along its edge.
  sink.quad(Layer.sidewalk, [0, 1, 0], [10, 1, 0], [10, 2, 1], [0, 2, 1], STONE, 0);
  roads.add([4, -5], [6, -5], [6, 5]);
  roads.add([4, -5], [6, 5], [4, 5]);
  roads.add([0, 0], [10, 0], [10, -2]);
  for (const _ of cutWalksInSteps(sink, roads)) void _;
  const { ground } = sink.result();
  let area = 0;
  for (let i = 0; i < ground.length; i += 21) {
    const [ax, ay, az, bx, bz, cx, cz] = [ground[i]!, ground[i + 1]!, ground[i + 2]!, ground[i + 7]!, ground[i + 9]!, ground[i + 14]!, ground[i + 16]!];
    area += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
    assert.ok(Math.max(ax, bx, cx) <= 4.001 || Math.min(ax, bx, cx) >= 5.999, "a piece of the walk still lies on the street");
    assert.ok(Math.abs(ay - 1 - az) < 1e-5, "the walk keeps its slope");
  }
  assert.ok(Math.abs(area - 8) < 0.01, `${area} of the walk is left`);
});

// The highest drawn point of some layers at a place.
function heights(triangles: readonly [Point3, Point3, Point3][], x: number, z: number): number {
  let top = -Infinity;
  for (const [a, b, c] of triangles) {
    const det = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
    if (Math.abs(det) < 1e-7) continue;
    const u = ((x - a[0]) * (c[2] - a[2]) - (z - a[2]) * (c[0] - a[0])) / det, v = ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) / det;
    if (u >= 0 && v >= 0 && u + v <= 1) top = Math.max(top, a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v);
  }
  return top;
}

test("in Rome the walks stop at the kerb of a crossing street and the hill stays under the paving", () => {
  const map = cityMap("rome"), index = new BackdropIndex(map, new Set(), true);
  while (!index.prepare());
  // A junction near the Colosseum valley, the slope of the Capitol, the square of the Colosseum.
  const places: [number, number][] = [[369, 336], [-108, 34], [185.8, 87.5]];
  const tiles = new Set<number>();
  for (const at of places) for (const [dx, dz] of [[0, 0], [96, 0], [-96, 0], [0, 96], [0, -96]] as const)
    tiles.add(index.key(GROUND_TILE, [at[0] + dx, at[1] + dz]));
  const land: [Point3, Point3, Point3][] = [], cover: typeof land = [], walk: typeof land = [], road: typeof land = [];
  for (const key of tiles) {
    const { ground, layers } = drawGround(map, index.detail!, index.ground.get(key)!, index.coverAt);
    for (const [into, wanted] of [[land, [Layer.land]], [cover, [Layer.cover]], [walk, [Layer.sidewalk, Layer.kerb]], [road, [Layer.minor, Layer.main]]] as const)
      for (const layer of wanted) for (let v = layers[layer]!; v < layers[layer + 1]!; v += 3) {
        const p = (k: number): Point3 => [ground[(v + k) * stride]!, ground[(v + k) * stride + 1]!, ground[(v + k) * stride + 2]!];
        into.push([p(0), p(1), p(2)]);
      }
  }
  const wrong = { walk: 0, land: 0, cover: 0 };
  let paved = 0;
  for (const [cx, cz] of places) {
    const near = (list: typeof land): typeof land => list.filter((t) => t.some((p) => Math.abs(p[0] - cx) < 24 && Math.abs(p[2] - cz) < 24));
    const [l, c, w, r] = [near(land), near(cover), near(walk), near(road)];
    for (let x = cx - 12.03; x < cx + 12; x += 0.31) for (let z = cz - 12.07; z < cz + 12; z += 0.31) {
      const street = heights(r, x, z);
      if (street === -Infinity) continue;
      paved++;
      if (heights(w, x, z) > street) wrong.walk++;
      if (heights(l, x, z) > street) wrong.land++;
      if (heights(c, x, z) > street) wrong.cover++;
    }
  }
  assert.ok(paved > 2000, `${paved} points on a street`);
  assert.deepEqual(wrong, { walk: 0, land: 0, cover: 0 });
}, 60_000);

test("bare earth comes through no garden and no yard on the hills of Rome", () => {
  const map = cityMap("rome"), index = new BackdropIndex(map, new Set(), true);
  while (!index.prepare());
  let points = 0;
  const through: string[] = [];
  // Steep gardens of the Oppian and Esquiline, and one that two tiles share.
  for (const at of [[335.2, -269.1], [995.8, 231.1], [457.2, -92.6], [386.5, -64.2], [832, 129]] as const) {
    const [l, c]: [Point3, Point3, Point3][][] = [[], []];
    for (const key of new Set([[-20, -20], [-20, 20], [20, -20], [20, 20]].map(([dx, dz]) => index.key(GROUND_TILE, [at[0] + dx!, at[1] + dz!])))) {
      const { ground, layers } = drawGround(map, index.detail!, index.ground.get(key)!, index.coverAt);
      for (const [into, layer] of [[l!, Layer.land], [c!, Layer.cover]] as const) for (let v = layers[layer]!; v < layers[layer + 1]!; v += 3) {
        const p = (k: number): Point3 => [ground[(v + k) * stride]!, ground[(v + k) * stride + 1]!, ground[(v + k) * stride + 2]!];
        if ([0, 1, 2].some((k) => Math.abs(p(k)[0] - at[0]) < 24 && Math.abs(p(k)[2] - at[1]) < 24)) into.push([p(0), p(1), p(2)]);
      }
    }
    for (let x = at[0] - 15.03; x < at[0] + 15; x += 0.37) for (let z = at[1] - 15.07; z < at[1] + 15; z += 0.37) {
      if (!index.coverAt(x, z)) continue;
      points++;
      if (heights(l!, x, z) >= heights(c!, x, z)) through.push(`${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
  assert.ok(points > 5000, `${points} points in a garden or yard`);
  assert.deepEqual(through, []);
}, 60_000);

test("the paving of the roads of Rome goes through every gate, with a kerb on both sides", () => {
  const map = cityMap("rome"), index = new BackdropIndex(map, new Set(), true);
  while (!index.prepare());
  const lanes = map.ways.filter((w) => w.kind === "service"), look = groundPalette("rome").asphalt;
  assert.ok(lanes.length > 15, `${lanes.length} lanes through gates`);
  const wrong: string[] = [];
  for (const lane of lanes) {
    const own = { ...[...index.ground.values()].find((items) => items.ways.some((i) => map.ways[i] === lane))! };
    delete own.roads;
    const { ground, layers } = drawGround(map, index.detail!, { ...own, ways: own.ways.filter((i) => map.ways[i] === lane), junctions: [], cover: [] }, index.coverAt);
    const [paved, kerbs] = [Layer.minor, Layer.kerb].map((layer) => layers[layer + 1]! - layers[layer]!), at = layers[Layer.minor]! * stride;
    const surface = Math.floor(ground[at + 6]!), same = look.color.every((v, k) => Math.abs(ground[at + 3 + k]! - v) < 1e-4);
    if (!paved || !same || surface !== Math.floor(surfaceOf(look.surface)) || !kerbs) wrong.push(`${lane.name ?? "street"} at ${lane.points[0]!.join(", ")}`);
  }
  assert.deepEqual(wrong, []);
}, 60_000);

test("the coping of the Tiber lies on its banks and never spans the air over the water", () => {
  const map = cityMap("rome"), index = new BackdropIndex(map, new Set(), true);
  while (!index.prepare());
  let pieces = 0, highest = 0;
  for (const items of index.ground.values()) {
    if (!items.water.length) continue;
    const { ground, layers } = drawGround(map, index.detail!, items, index.coverAt);
    for (let v = layers[Layer.quay]!; v < layers[Layer.quay + 1]!; v += 3) {
      const [x, y, z] = [0, 1, 2].map((axis) => [0, 1, 2].reduce((sum, k) => sum + ground[(v + k) * stride + axis]! / 3, 0)) as [number, number, number];
      highest = Math.max(highest, y - GROUND_Y - map.groundOffset(x, z));
      pieces++;
    }
  }
  assert.ok(pieces > 100, `${pieces} pieces of coping`);
  assert.ok(highest * CITY_UNIT < 0.5, `the coping stands ${(highest * CITY_UNIT).toFixed(2)} m over its bank`);
}, 60_000);
