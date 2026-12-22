// The Baths of Caracalla and Temple of Diana cutaways are authored in the exterior's own frame: every piece must land
// inside the footprint, in the right place along its long axis, and every great room must carry a reconstruction label.
import assert from "node:assert/strict";
import { test } from "vitest";
import { orientedBox, type PlaceFrame } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { caracallaFixtures } from "./rome-aventine-caracalla.ts";
import { dianaFixtures } from "./rome-aventine-diana.ts";

const frameOf = (placeId: string): PlaceFrame => {
  const scene = cityMapScene(romeSociety(), false, false);
  const place = scene.buildings.get(placeId) as unknown as { frame: PlaceFrame };
  assert.ok(place, `missing ${placeId}`);
  return place.frame;
};

/** The plan-space extent of the footprint along its own long axis (u) and cross axis (v), in metres. */
function extent(frame: PlaceFrame): { u: [number, number]; v: [number, number] } {
  const { lo, hi } = orientedBox(frame.rings[0] ?? []);
  return { u: [lo[0] * M, hi[0] * M], v: [lo[1] * M, hi[1] * M] };
}

function spread(frame: PlaceFrame, fixtures: ReturnType<typeof caracallaFixtures>): number {
  const { u, v } = extent(frame), { u: uAxis } = orientedBox(frame.rings[0] ?? []);
  const vAxis: [number, number] = [-uAxis[1], uAxis[0]];
  let outside = 0;
  for (const fixture of fixtures) {
    for (const face of fixture.faces) {
      for (const [x = 0, , z = 0] of face.points) {
        const pu = (x * uAxis[0] + z * uAxis[1]) * M, pv = (x * vAxis[0] + z * vAxis[1]) * M;
        if (pu < u[0] - 6 || pu > u[1] + 6 || pv < v[0] - 6 || pv > v[1] + 6) outside++;
      }
    }
  }
  return outside;
}

test("Caracalla cutaway fills its footprint with the great rooms, pools and colonnades, all labelled as reconstruction", () => {
  const frame = frameOf("av-thermae-caracallae"), fixtures = caracallaFixtures(frame);
  assert.equal(spread(frame, fixtures), 0, "every Caracalla fixture point lies inside the footprint");
  const faces = fixtures.flatMap((f) => f.faces), labels = fixtures.flatMap((f) => f.labels);
  assert.ok(faces.length > 4000, `Caracalla interior is rich (${faces.length} faces)`);
  for (const room of [/Natatio/, /Frigidarium/, /Tepidarium/, /Caldarium/, /Palaestra/, /Farnese Hercules/]) {
    assert.ok(labels.some((l) => room.test(l.name)), `missing label ${room}`);
  }
  assert.ok(labels.every((l) => /reconstruct/.test(l.name)), "every Caracalla label says reconstruction");
});

test("Diana cutaway shows the cella floor people walk on, colonnade, cella and a cult statue taller than a person", () => {
  const frame = frameOf("av-temple-diana"), fixtures = dianaFixtures(frame);
  assert.equal(spread(frame, fixtures), 0, "every Diana fixture point lies inside the footprint");
  const faces = fixtures.flatMap((f) => f.faces), labels = fixtures.flatMap((f) => f.labels);
  assert.ok(faces.length > 1000, `Diana interior is a temple (${faces.length} faces)`);
  assert.ok(labels.some((l) => /Cult statue of Diana/.test(l.name)));
  assert.ok(labels.every((l) => /reconstruct/.test(l.name)), "every Diana label says reconstruction");
  const highest = Math.max(...faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
  assert.ok(highest * M > 5.5, `the cult statue stands on its base (${(highest * M).toFixed(1)} m)`);
  // Priests and visitors walk at the floor of the place: the 3.8 m podium belongs to the outside, or they stand in its stone.
  const floors = faces.filter((f) => new Set(f.points.map((p) => p[1])).size === 1 && Math.max(...f.points.map((p) => p[0] ?? 0)) - Math.min(...f.points.map((p) => p[0] ?? 0)) > frame.layout.hallRun[1]);
  assert.ok(floors.length >= 2 && floors.every((f) => (f.points[0]![1] ?? 0) * M < 0.45), "the marble floors lie where people walk");
});
