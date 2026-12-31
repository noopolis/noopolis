import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, inFootprint } from "../../../shared/layout/index.ts";
import { withPlainColumns } from "./ancient-column-style.ts";
import { cityMap } from "./city-map-data.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const map = cityMap("rome");
const same = (p: Point2, q: Point2) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;

/** The roof strips of a colonnade: the faces that run from one side of the mapped outline to its court. */
function roofStrips(name: string) {
  const building = map.buildings.find((b) => b.name === name && !b.hidden)!, outline = building.rings[0]!;
  const m = citySolids();
  m.instances = [];
  withPlainColumns(() => mapLandmark(map, building)!.draw(m, map, building));
  const strips = m.faces.map(({ points }) => points.map((p): Point2 => [p[0]!, p[2]!]))
    .map((ring) => ({ ring, outer: ring.filter((p) => outline.some((q) => same(p, q))), inner: ring.filter((p) => !outline.some((q) => same(p, q))) }))
    .filter(({ ring, outer, inner }) => ring.length === 4 && inner.length === 2 && outer.length === 2 && !same(outer[0]!, outer[1]!));
  return { outline, strips };
}

/** Points spread over the box around a ring that lie in it. */
function* pointsIn(ring: readonly Point2[], steps = 60): Generator<Point2> {
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs);
  for (let i = 0; i < steps; i++) for (let k = 0; k < steps; k++) {
    const p: Point2 = [x0 + (Math.max(...xs) - x0) * (i + .5) / steps, z0 + (Math.max(...zs) - z0) * (k + .5) / steps];
    if (inFootprint(p, [ring])) yield p;
  }
}

test.each([
  "Divorum", "Porticus Octaviae", "Porticus Philippi", "Porticus Minucia Frumentaria", "Porticus Pompei", "Crypta Balbi", "Porticus Europae",
  "Porticus of Bonus Eventus",
])("%s keeps its court open under four roof strips that follow the mapped outline", (name) => {
  const { outline, strips } = roofStrips(name);
  assert.equal(strips.length, outline.length, "one strip for each side");
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    assert.equal(strips.filter(({ outer }) => outer.some((p) => same(p, a)) && outer.some((p) => same(p, b))).length, 1, `side ${i} of the outline has its strip`);
  });
  const corners = strips.flatMap(({ inner }) => inner).filter((p, i, all) => all.findIndex((q) => same(p, q)) === i);
  assert.equal(corners.length, 4, "the strips meet at the corners of the court");
  const centre: Point2 = [corners.reduce((s, p) => s + p[0], 0) / 4, corners.reduce((s, p) => s + p[1], 0) / 4];
  const court = corners.sort((p, q) => Math.atan2(p[1] - centre[1], p[0] - centre[0]) - Math.atan2(q[1] - centre[1], q[0] - centre[0]));
  // A face is drawn as triangles from its first corner, so a strip with a dent covers more than its own outline.
  const drawn = strips.flatMap(({ ring: [p, q, r, s] }) => [[p!, q!, r!], [p!, r!, s!]]);
  const covers = (p: Point2) => drawn.filter((triangle) => inFootprint(p, [triangle])).length;
  const open = [...pointsIn(court)], all = [...pointsIn(outline)];
  assert.ok(open.length > 1000);
  assert.equal(open.filter((p) => covers(p) > 0).length, 0, "no roof over the court");
  assert.equal(all.filter((p) => covers(p) > 1).length, 0, "no strip crosses another");
  assert.equal(all.filter((p) => covers(p) === 0 && !inFootprint(p, [court])).length, 0, "no gap between the outline and the court");
});
