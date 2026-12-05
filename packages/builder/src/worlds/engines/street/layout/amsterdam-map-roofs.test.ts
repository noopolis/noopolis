// A map building's ridged roof stands on its own footprint: none of its slopes, gable walls or ridge reaches over a
// neighbour, however far the footprint is from a rectangle.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { skippedBuilding } from "../three/amsterdam-backdrop.ts";
import { amsterdamMap, type MapBuilding } from "./amsterdam-map-data.ts";
import { drawMapBuilding, eaveOf } from "./amsterdam-map-places.ts";
import { projectOnSegment } from "./amsterdam-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

const map = amsterdamMap();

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
