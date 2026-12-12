// A map building's ridged roof stands on its own footprint: none of its slopes, gable walls or ridge reaches over a
// neighbour, however far the footprint is from a rectangle.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, inFootprint, orientedBox, ringArea } from "../../../shared/layout/index.ts";
import { skippedBuilding } from "../three/city-backdrop.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { drawMapBuilding, eaveOf } from "./city-map-places.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { roofHeight } from "./city-map-roof-model.ts";
import type { Point2 } from "./street-path-types.ts";

const map = cityMap("amsterdam");

test("a gabled map building's roof stands on its own footprint, not over its neighbours", () => {
  const reach = (b: MapBuilding): number => {
    const { u, v, lo, hi } = orientedBox(b.rings[0]!), at = ([a, c]: Point2): Point2 => [u[0] * a + v[0] * c, u[1] * a + v[1] * c];
    return ringArea([at(lo), at([hi[0], lo[1]]), at(hi), at([lo[0], hi[1]])]) - ringArea(b.rings[0]!);
  };
  // Small houses whose footprint is no rectangle, which a roof on its enclosing box would overhang.
  const houses = map.buildings.filter((b) => !skippedBuilding(b, new Set()) && b.use === "house" && b.rings.length === 1 && eaveOf(b) < b.top
    && reach(b) > 1).slice(0, 300);
  assert.ok(houses.length >= 100);
  const outside = houses.flatMap((b) => {
    const m = citySolids();
    drawMapBuilding(m, b, "#7a3529");
    // On the footprint: inside it, or on one of its walls.
    const on = (p: Point2): boolean => inFootprint(p, b.rings) || b.rings.some((ring) => ring.some((a, i) =>
      projectOnSegment(p, a, ring[(i + 1) % ring.length]!).distance < 1e-3));
    return m.faces.some((face) => face.points.some(([x = 0, , z = 0]) => !on([x, z]))) ? [b.index] : [];
  });
  assert.deepEqual(outside, []);
});

test("a real roof reaches its walls: a wall reads the roof just inside it, not the base beside a snapped region", () => {
  let walls = 0, low = 0;
  for (const b of map.buildings) {
    const model = b.roofModel, ring = b.rings[0];
    if (!model || !ring || ring.length < 3) continue;
    const turn = Math.sign(ringArea(ring.map(([x, z]) => [x, z])));
    ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (length < 0.3) return;
      walls++;
      const [mx, mz] = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], [nx, nz] = [-(c[1] - a[1]) / length * turn * 0.06, (c[0] - a[0]) / length * turn * 0.06];
      const inside = Math.max(roofHeight(model, mx + nx, mz + nz), roofHeight(model, mx - nx, mz - nz));
      if (inside - roofHeight(model, mx, mz) > 0.4) low++;
    });
  }
  assert.ok(walls > 100_000, `${walls} walls`);
  assert.ok(low / walls < 0.02, `${low} of ${walls} walls read low`);
});
