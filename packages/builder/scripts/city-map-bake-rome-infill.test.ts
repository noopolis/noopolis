// The ground between the blocks of Rome is laid out: no bare spot is left, and nothing laid there stands in another thing.
import assert from "node:assert/strict";
import { test } from "vitest";
import { INFILL_AREAS, INFILL_OTHER_AREAS } from "./city-map-bake-rome-infill-data.ts";
import { footprintOverlap } from "../src/worlds/shared/layout/index.ts";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { wayHalfWidth } from "../src/worlds/engines/street/layout/city-map-way-width.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { Point2 } from "../src/worlds/engines/street/layout/street-path-types.ts";

const map = cityMap("rome");
/** The farthest a spot may lie from the next wall, garden, yard or street edge (m). */
const BARE_M = 8;

function inside([x, z]: Point2, ring: readonly Point2[]): boolean {
  let odd = false;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]!; if (a[1] > z !== b[1] > z && x < a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) odd = !odd; });
  return odd;
}
function toSegment(p: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], long = dx * dx + dz * dz;
  const t = long ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / long)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}
const boxOf = (ring: readonly Point2[]): [number, number, number, number] => [
  Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1])),
];

const PATCH = 32;
/** What lies near a spot: every item is filed under the patches of ground its box touches, `pad` round it. */
function byPatch<T extends { box: readonly number[] }>(items: readonly T[], pad: number): (at: Point2) => readonly T[] {
  const patches = new Map<string, T[]>();
  for (const item of items) {
    const [x0, x1, z0, z1] = item.box.map((v, i) => Math.floor((v + (i % 2 ? pad : -pad)) / PATCH)) as [number, number, number, number];
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const key = `${i} ${j}`;
      (patches.get(key) ?? patches.set(key, []).get(key)!).push(item);
    }
  }
  return ([x, z]) => patches.get(`${Math.floor(x / PATCH)} ${Math.floor(z / PATCH)}`) ?? [];
}

test("no bare spot is left between the blocks of the Esquiline and the regions round the centre", () => {
  const reach = BARE_M / CITY_UNIT, bare: string[] = [];
  const rings = [...map.buildings.filter((b) => !b.hidden).map((b) => b.rings[0]!), ...map.cover.map((c) => c.rings[0]!), ...map.water.map((w) => w[0]!)].filter((r) => r.length > 2);
  const solidsAt = byPatch(rings.map((ring) => ({ ring, box: boxOf(ring) })), reach);
  const streetsAt = byPatch(map.ways.flatMap((w) => w.points.slice(1).map((b, i) => ({ a: w.points[i]!, b, half: wayHalfWidth(w), box: boxOf([w.points[i]!, b]) }))), reach + 6);
  let spots = 0;
  for (const area of [...INFILL_AREAS, ...INFILL_OTHER_AREAS]) {
    const [l, r, n, f] = boxOf(area);
    for (let x = l; x < r; x += 2) for (let z = n; z < f; z += 2) {
      const at: Point2 = [x, z];
      if (!inside(at, area) || area.some((p, i) => toSegment(at, p, area[(i + 1) % area.length]!) < reach)) continue;
      spots++;
      if (solidsAt(at).some(({ ring }) => inside(at, ring) || ring.some((p, i) => toSegment(at, p, ring[(i + 1) % ring.length]!) < reach))) continue;
      if (streetsAt(at).some((s) => toSegment(at, s.a, s.b) < reach + s.half)) continue;
      bare.push(`${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  }
  assert.ok(spots > 200_000, `${spots} spots looked at`);
  assert.deepEqual(bare, []);
});

test("the garden walls of Rome cross no building and no street", () => {
  const walls = map.barriers.filter((b) => b.kind === "wall");
  assert.ok(walls.length > 200, `${walls.length} garden walls`);
  const standing = map.buildings.filter((b) => !b.hidden && b.rings[0]!.length > 2).map((b) => ({ index: b.index, ring: b.rings[0]!, box: boxOf(b.rings[0]!) }));
  const hits: string[] = [];
  for (const wall of walls) for (const p of wall.points) {
    for (const b of standing) if (p[0] > b.box[0] && p[0] < b.box[1] && p[1] > b.box[2] && p[1] < b.box[3] && inside(p, b.ring)) hits.push(`wall at ${p.join(", ")} in building ${b.index}`);
    for (const [i, w] of map.ways.entries()) if (w.points.some((b, k) => k > 0 && toSegment(p, w.points[k - 1]!, b) < wayHalfWidth(w))) hits.push(`wall at ${p.join(", ")} in street ${i}`);
  }
  assert.deepEqual(hits, []);
});

test("no tree of Rome stands in a garden wall", () => {
  const walls = map.barriers.filter((b) => b.kind === "wall").flatMap((w) => w.points.slice(1).map((b, i) => ({ a: w.points[i]!, b, box: boxOf([w.points[i]!, b]) })));
  const hits = map.trees.filter(([x, z]) => walls.some(({ a, b, box }) => x > box[0] - 1 && x < box[1] + 1 && z > box[2] - 1 && z < box[3] + 1 && toSegment([x, z], a, b) * CITY_UNIT < 0.8));
  assert.ok(map.trees.length > 2000, `${map.trees.length} trees`);
  assert.deepEqual(hits, []);
});

test("no two buildings of the Esquiline plots share ground", () => {
  // Two reaches of the city wall meet end to end at a bend, one corner in the other.
  const cityWall = (name = ""): boolean => name.startsWith("Aurelian Wall");
  const list = map.buildings.filter((b) => !b.hidden && b.rings[0]!.length > 2).map((b) => ({ b, box: boxOf(b.rings[0]!) }));
  const first = Math.max(...list.filter((o) => o.b.name === "Servian Wall Esquiline").map((o) => o.b.index)) + 1, last = list.filter((o) => o.b.index >= first);
  assert.ok(last.length > 200, `${last.length} buildings laid on the plots`);
  const hits = last.flatMap(({ b, box }) => list.filter((o) => o.b.index < b.index && o.box[0] < box[1] && o.box[1] > box[0] && o.box[2] < box[3] && o.box[3] > box[2] && !(cityWall(b.name) && cityWall(o.b.name)) && footprintOverlap(b.rings, o.b.rings) > 0.001).map((o) => `${b.index} in ${o.b.index}`));
  assert.deepEqual(hits, []);
});
