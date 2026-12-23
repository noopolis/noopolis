// All of Rome, every district: no torch, tree or street stands in or runs through something else. Counted over every object the
// map places, so a new district or a moved street that breaks it fails here.
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { citySolids, inFootprint } from "../../../shared/layout/index.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import { plantTrees } from "./city-tree-plan.ts";
import type { Point2 } from "./street-path-types.ts";

const map = cityMap("rome");
const toSegment = (p: Point2, a: Point2, b: Point2): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const toWall = (p: Point2, b: MapBuilding): number => Math.min(...b.rings.flatMap((ring) => ring.map((q, i) => toSegment(p, q, ring[(i + 1) % ring.length]!))));
const onStreet = (p: Point2): boolean => map.ways.some((w) => w.kind !== "footway" && w.points.some((q, i) => i > 0 && toSegment(p, w.points[i - 1]!, q) < wayHalfWidth(w)));
const at = ([x, z]: Point2): string => `${x.toFixed(1)}, ${z.toFixed(1)}`;

const standing = map.buildings.filter((b) => !b.hidden && (b.rings[0]?.length ?? 0) > 2).map((b) => {
  const ring = b.rings[0]!, x = ring.reduce((s, p) => s + p[0], 0) / ring.length, z = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  return { b, x, z, reach: Math.max(...ring.map((p) => Math.hypot(p[0] - x, p[1] - z))) };
});
const near = (p: Point2, room: number): MapBuilding[] => standing.filter((s) => Math.hypot(p[0] - s.x, p[1] - s.z) < s.reach + room).map((s) => s.b);
/** Gates, arches and aqueducts: a street goes through them, between their piers. */
const passable = (b: MapBuilding): boolean => /^(Porta |Arch |Arco |Arcus |Aqua )/.test(b.name ?? "");

test("no torch of Rome stands in or against a wall, a gate or an aqueduct, or on a roadway", () => {
  const lamps = map.furniture.filter((f) => f.kind === "lamp");
  assert.ok(lamps.length > 900, `${lamps.length} torches light the city`);
  const inWall = lamps.flatMap(({ at: p }) => near(p, 1).filter((b) => inFootprint(p, b.rings) || toWall(p, b) * CITY_UNIT < 0.25).map((b) => `${at(p)} at ${b.name ?? b.index}`));
  assert.deepEqual(inWall, []);
  assert.deepEqual(lamps.filter(({ at: p }) => onStreet(p)).map(({ at: p }) => at(p)), []);
});

test("no pier of a gate, an arch or an aqueduct stands in a street of Rome", () => {
  const hits = new Set<string>();
  for (const { b } of standing.filter((s) => passable(s.b))) {
    const landmark = mapLandmark(map, b);
    if (!landmark) continue;
    const mesh = citySolids();
    landmark.draw(mesh, map, b);
    // Standing faces only: a floor or a footing below the pavement is no pier.
    for (const { points } of mesh.faces.filter((f) => Math.max(...f.points.map((q) => q[1] ?? 0)) > Math.min(...f.points.map((q) => q[1] ?? 0)) + 0.6)) for (const [x = 0, y = 0, z = 0] of points) {
      if (y > map.groundOffset(x, z) + 0.2) continue;
      const street = map.ways.findIndex((w) => w.points.some((q, i) => i > 0 && toSegment([x, z], w.points[i - 1]!, q) < wayHalfWidth(w) - 0.05));
      if (street >= 0) hits.add(`${b.name} ${b.index} in ${map.ways[street]!.name ?? "a street"} ${street}`);
    }
  }
  assert.deepEqual([...hits], []);
});

test("no footing of a gate or an arch crosses the lane that goes through it", () => {
  const lanes = map.ways.flatMap((w, index) => (w.kind === "service" ? w.points.slice(1).map((b, i) => ({ a: w.points[i]!, b, name: `${w.name ?? "a street"} ${index}` })) : []));
  assert.ok(lanes.length > 15, `${lanes.length} lanes through gates`);
  const side = (p: Point2, a: Point2, b: Point2): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const hits = new Set<string>();
  for (const { b } of standing.filter((s) => passable(s.b))) {
    const mesh = citySolids();
    mapLandmark(map, b)?.draw(mesh, map, b);
    for (const { points } of mesh.faces) {
      const ys = points.map((q) => q[1] ?? 0), plan = points.map(([x = 0, , z = 0]): Point2 => [x, z]), from = plan[0]!;
      const to = plan.reduce((far, p) => (Math.hypot(p[0] - from[0], p[1] - from[1]) > Math.hypot(far[0] - from[0], far[1] - from[1]) ? p : far), from), ground = map.groundOffset(...from) + 0.3;
      if (Math.max(...ys) - Math.min(...ys) < 0.05 || Math.max(...ys) < ground + 0.1 || Math.min(...ys) > ground + 0.8) continue;
      for (const l of lanes) if (side(from, l.a, l.b) * side(to, l.a, l.b) < 0 && side(l.a, from, to) * side(l.b, from, to) < 0) hits.add(`${b.name} across ${l.name}`);
    }
  }
  assert.deepEqual([...hits], []);
});

test("no street of Rome runs through a building, only through gates, arches and aqueducts", () => {
  const hits = new Set<string>();
  map.ways.forEach((w, index) => w.points.forEach((q, i) => {
    const a = w.points[i - 1];
    if (!a) return;
    const steps = Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / 0.8) || 1;
    for (let k = 0; k <= steps; k++) {
      const p: Point2 = [a[0] + ((q[0] - a[0]) * k) / steps, a[1] + ((q[1] - a[1]) * k) / steps];
      for (const b of near(p, 3)) if (!passable(b) && (inFootprint(p, b.rings) || toWall(p, b) < wayHalfWidth(w) - 0.1)) hits.add(`${w.name ?? "street"} ${index} through ${b.name ?? b.index}`);
    }
  }));
  assert.deepEqual([...hits], []);
});

test("no tree of Rome grows in a building or reaches through a roof or a wall, and none stands in a street", () => {
  const trees = plantTrees(map);
  assert.ok(trees.length > 1500, `${trees.length} trees`);
  const hits = trees.flatMap((t) => {
    const p: Point2 = [t.x, t.z], crown = (t.height * t.width) / 2;
    const wall = near(p, crown).find((b) => inFootprint(p, b.rings) || toWall(p, b) < crown);
    return wall ? [`${t.kind} ${at(p)} in ${wall.name ?? wall.index}`] : [];
  });
  assert.deepEqual(hits, []);
  assert.deepEqual(trees.filter((t) => onStreet([t.x, t.z])).map((t) => at([t.x, t.z])), []);
});
