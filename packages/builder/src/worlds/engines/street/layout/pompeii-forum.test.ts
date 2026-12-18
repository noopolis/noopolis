import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { forumPoint } from "./pompeii-forum-frame.ts";

test("the complete Forum terrace stays level within 1 cm and preserves the surrounding relief", () => {
  const map = cityMap("pompeii");
  for (let u = -26; u <= 21; u++) {
    for (let v = -80; v <= 80; v++) {
      const h = map.groundOffset(...forumPoint(u, v)) * CITY_UNIT;
      assert.ok(Math.abs(h - 26) < 0.005, String([u, v, h]));
    }
  }
  assert.ok(Math.abs(map.groundOffset(0, -100) * CITY_UNIT - 32) < 0.5);
  assert.ok(Math.abs(map.groundOffset(-184, 111) * CITY_UNIT - 24) < 0.5);
});

import { citySolids, inFootprint, ringArea, toWorld } from "../../../shared/layout/index.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { forumMetres } from "./pompeii-forum-frame.ts";

function model(name: string) {
  const map = cityMap("pompeii"), b = map.buildings.find((lot) => !lot.hidden && lot.name === name);
  assert.ok(b, name);
  const landmark = mapLandmark(map, b);
  assert.ok(landmark, name);
  const m = citySolids();
  landmark.draw(m, map, b);
  const points = m.faces.flatMap((f) => f.points).map(([x, y, z]) => {
    const [u, v] = forumMetres(x!, z!);
    return { u, v, h: (y! - GROUND_Y - map.groundOffset(x!, z!)) * CITY_UNIT };
  });
  return { map, b, points };
}

test("civic sites keep the surveyed centres inside their lots, including all three halls outside the square", () => {
  // Polygon centroids (metres), measured independently in P-LOD property.ttl.
  for (const [name, u, v, area] of [
    ["Western Municipal Hall", -23.2, 87.2, 205], ["Curia of Pompeii", -9.2, 86.7, 208],
    ["Eastern Municipal Hall", 2.8, 86.3, 195], ["Temple of Fortuna Augusta", 23.9, -143.3, 226],
    ["Forum Baths", -22.8, -118.6, 1308], ["Forum Holitorium", -30.8, -42.7, 336],
    ["Comitium", 31.7, 64.3, 461], ["Temple of the Genius Augusti", 33.6, -3.4, 458],
    ["Sanctuary of the Public Lares", 27.7, -26.4, 594],
  ] as const) {
    const { b, points } = model(name);
    assert.ok(inFootprint(forumPoint(u, v), b.rings), name);
    const ring = b.rings[0]!;
    assert.ok(Math.abs(ringArea(ring) * CITY_UNIT ** 2 / area - 1) < .025, name);
    let sum = 0, cx = 0, cz = 0;
    for (const [i, p] of ring.entries()) {
      const [x, z] = forumMetres(...p), [a, d] = forumMetres(...ring[(i + 1) % ring.length]!);
      const weight = x * d - z * a;
      sum += weight;
      cx += weight * (x + a);
      cz += weight * (z + d);
    }
    assert.ok(Math.hypot(cx / (3 * sum) - u, cz / (3 * sum) - v) < .25, name);
    if (v > 80) assert.ok(ring.every((p) => forumMetres(...p)[1] > 77), name);
    assert.ok(points.every((p) => Number.isFinite(p.h)) && points.some((p) => p.h <= 0), name);
  }
});

test("porticoes rise in two orders, the measures sit at Apollo and arches span the approaches", () => {
  const west = model("Forum Holitorium").points, east = model("Comitium").points;
  const south = model("Curia of Pompeii").points;
  for (const [points, u, v] of [[west, -19.8, 0], [east, 14.4, 0], [south, -2.7, 71]] as const) {
    for (const y of [.21, 4.88, 8]) {
      assert.ok(points.some((p) => Math.hypot(p.u - u, p.v - v) < 2 && Math.abs(p.h - y) < .04));
    }
  }
  assert.equal(west.filter((p) => Math.abs(p.u + 25.5) < 1 && Math.abs(p.v + 11.2) < 1.4
    && (Math.abs(p.h - 1.015) < .001 || Math.abs(p.h - 1.645) < .001)).length, 12 * 8);
  const north = model("Temple of Jupiter").points;
  for (const [points, u, v] of [[north, -15.95, -47.25], [north, 6.9, -78.65], [north, -17.2, -75.5],
    [south, -2.05, 64.35], [model("Temple of Fortuna Augusta").points, 5.9, -154.7]] as const) {
    assert.ok(points.some((p) => Math.abs(p.u - u) < .05 && Math.abs(p.v - v) < 2.3 && p.h > 3.5));
  }
});

test("the bath cutaway places the four rooms on B to E and leaves the east entrance outside the roof", () => {
  const { map, b, points } = model("Forum Baths");
  const visit = mapVisits(map, new Set()).open(mapBuildingId(b.index));
  const frame = visit?.building.frame;
  assert.ok(frame);
  const floor = frame.fixtures?.[0];
  assert.ok(floor);
  assert.equal(floor.labels.length, 4);
  for (const [name, u, v] of [["Apodyterium", -9.9, -126.9], ["Frigidarium", -11.7, -117.7],
    ["Tepidarium", -17.3, -126], ["Caldarium", -23.6, -123.7]] as const) {
    const at = floor.labels.find((l) => l.name === name)!.at;
    const [x, , z] = toWorld(frame, [frame.x + at[0], 0, frame.z + at[2]]);
    const [a, d] = forumMetres(x, z);
    assert.ok(Math.hypot(a - u, d - v) < .5, name);
  }
  assert.ok(points.filter((p) => p.h > 6).every((p) => p.u < -5.8));
  assert.ok(floor.faces.length > 700, "telamones, basins and benches");
});

test("Porta Marina has a long common barrel and separate unequal throats", () => {
  const { b, points } = model("Porta Marina");
  assert.ok(Math.abs(ringArea(b.rings[0]!) * CITY_UNIT ** 2 - 34.3 * 10.3) < 6);
  // 12 intrados facets with two spandrels per bay, plus the piers and stairs.
  assert.ok(points.length > 4 * 3 * 12 * 3);
  assert.ok(points.some((p) => p.u < -181 && p.h > 4));
  assert.ok(points.some((p) => p.u > -151 && p.h > 4));
});
