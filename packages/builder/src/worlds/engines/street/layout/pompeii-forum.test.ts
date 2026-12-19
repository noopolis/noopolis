import assert from "node:assert/strict";
import { test } from "vitest";
import { ancientColumn } from "./ancient-orders.ts";
import { buildingFinishes } from "./ancient-finishes.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { citySolids, inFootprint, ringArea, toWorld } from "../../../shared/layout/index.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { ringOf } from "./pompeii-bath-hall-kit.ts";
import { FORUM_SPACES } from "./pompeii-bath-plod-spaces.ts";
import { forumMetres, forumPoint } from "./pompeii-forum-frame.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";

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
  return { map, b, points, faces: m.faces };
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
  // The measures table belongs to the Mensa Ponderaria parcel (VII.7.31, r7-i7-p31); the Holitorium no longer draws it.
  const onTable = (p: { u: number; v: number; h: number }) => Math.abs(p.u + 25.5) < 1 && Math.abs(p.v + 11.2) < 1.4
    && (Math.abs(p.h - 1.015) < .001 || Math.abs(p.h - 1.645) < .001);
  assert.equal(model("Mensa Ponderaria").points.filter(onTable).length, 12 * 8);
  assert.equal(west.filter(onTable).length, 0);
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
  assert.ok(floor.labels.length >= 4);
  // Rooms come from the excavated P-LOD outlines (r7-i5-p2-space-*): each named room label lies inside its outline.
  for (const [name, space] of [["Apodyterium", "buppercase"], ["Frigidarium", "cuppercase"],
    ["Tepidarium", "duppercase"], ["Caldarium", "euppercase"]] as const) {
    const at = floor.labels.find((l) => l.name === name)!.at;
    const [x, , z] = toWorld(frame, [frame.x + at[0], 0, frame.z + at[2]]);
    assert.ok(inFootprint([x, z], [ringOf(FORUM_SPACES, space)]), `${name} lies in P-LOD space ${space}`);
  }
  for (const extra of ["Colonnaded Garden Court", "Praefurnium & Hypocaust", "Women's Caldarium"]) {
    assert.ok(floor.labels.some((l) => l.name === extra), `Forum Baths includes ${extra}`);
  }
  assert.ok(points.filter((p) => p.h > 6).every((p) => p.u < -5.8));
  assert.ok(floor.faces.length > 700, "telamones, basins and benches");
});

test("Porta Marina has a long common barrel and separate unequal throats", () => {
  const { map, b, faces } = model("Porta Marina");
  const f = landmarkFrame(b.rings[0]!);
  assert.ok(Math.abs(2 * f.halfU * CITY_UNIT - 34.3) < .25);

  const sign = f.u[0] > 0 ? 1 : -1;
  const base = GROUND_Y + map.groundOffset(f.cx, f.cz);
  // Intersect the actual outside face with a horizontal plane 1.5 m above grade.
  const ranges = faces.flatMap(({ points }) => {
    const local = points.map(([x, y, z]) => {
      const along = ((x! - f.cx) * f.u[0] + (z! - f.cz) * f.u[1]) * sign;
      const across = ((x! - f.cx) * f.u[1] - (z! - f.cz) * f.u[0]) * sign;
      return { v: along + 17.15 / CITY_UNIT, u: across * CITY_UNIT, h: (y! - base) * CITY_UNIT };
    });
    if (!local.every(({ v }) => Math.abs(v) < 1e-5)) return [];
    if (!local.some(({ h }) => h < 1.5) || !local.some(({ h }) => h > 1.5)) return [];
    return [[Math.min(...local.map(({ u }) => u)), Math.max(...local.map(({ u }) => u))] as const];
  });
  assert.ok(Math.abs(Math.max(...ranges.map((r) => r[1])) - 5.15) < .001);
  assert.ok(Math.abs(Math.min(...ranges.map((r) => r[0])) + 5.15) < .001);
  const blocked = (x: number) => ranges.some(([l, r]) => x >= l && x <= r);
  for (let i = -500; i <= 500; i++) {
    const x = (i + .5) / 100;
    assert.equal(blocked(x), x < -2.25 || (x > 1.05 && x < 1.95) || x > 3.7);
  }
});

test("Fortuna faces west with four columns on the front, two flank pairs and a split altar stair", () => {
  const { b, faces, points } = model("Temple of Fortuna Augusta");
  const base = b.base * CITY_UNIT + .11 * CITY_UNIT;
  const top = faces.filter((face) => face.points.every((p) => Math.abs((p[1]! - GROUND_Y) * CITY_UNIT - base - 9.58) < .001))
    .map((face) => {
    const [u, v] = forumMetres(face.points.reduce((sum, p) => sum + p[0]!, 0) / face.points.length,
      face.points.reduce((sum, p) => sum + p[2]!, 0) / face.points.length);
    const c = Math.cos(.151), s = Math.sin(.151);
    return { along: (u - 12.05) * c - (v + 141.46) * s, across: (u - 12.05) * s + (v + 141.46) * c };
  });
  for (const distance of [7.4, 9.475, 11.55]) {
    const capitals = top.filter((p) => Math.abs(p.along - distance) < .05);
    assert.equal(capitals.length, distance === 7.4 ? 4 : 2);
    assert.ok(capitals.some((p) => p.across < -3.7) && capitals.some((p) => p.across > 3.7));
  }
  assert.ok(points.some((p) => p.u > 12 && p.u < 15 && p.v < -140 && p.h > 2.5));
});

test("the north and east approaches spread the climb beyond the baths and Macellum", () => {
  const map = cityMap("pompeii");
  for (const [name, max] of [["Forum Baths", 3.5], ["Macellum", 2.5], ["Temple of Fortuna Augusta", 2.1]] as const) {
    const b = map.buildings.find((lot) => !lot.hidden && lot.name === name)!;
    for (const p of b.rings[0]!) {
      const wall = (b.base - map.groundOffset(...p)) * CITY_UNIT;
      assert.ok(wall >= 0 && wall < max, name + " " + wall);
    }
  }
  for (let v = -155; v < -80; v++) {
    const rise = map.groundOffset(...forumPoint(6, v)) - map.groundOffset(...forumPoint(6, v + 1));
    assert.ok(rise * CITY_UNIT < .15, String([v, rise * CITY_UNIT]));
  }
});

test("the bath cutaway keeps its staff without labelling the suite as an office", () => {
  const { map, b } = model("Forum Baths");
  const staff = { type: "office", name: "Office 1", people: [] };
  const named = { ...staff, name: "Praefurnium" };
  const plan = mapLandmark(map, b)!.plan(map, b, [[staff, named]]);
  assert.equal(plan.floors[0]![0]!.name, "Bath attendants");
  assert.equal(plan.floors[0]![0]!.people, staff.people);
  assert.equal(plan.floors[0]![1], named);
});

test("classical columns turn round shafts, Basilica uses brick columns and Lares carries coloured marble veneer", () => {
  const col = citySolids();
  ancientColumn(col, 0, 0, 0, 0.2, 3.0, "corinthian", "#e6dfd0", "#d0c7b5", 0);
  // 10 sides x 2 profile bands = 20 shaft/capital faces plus 5 abacus faces.
  assert.ok(col.faces.length >= 10 * 2 + 5, `expected round 10-sided column, got ${col.faces.length} faces`);

  const map = cityMap("pompeii");
  for (const [name, check] of [
    ["Basilica of Pompeii", (finishes: Set<string | undefined>) => {
      assert.ok(finishes.has("latericium"), "Basilica columns use Roman brick (latericium)");
    }],
    ["Sanctuary of the Public Lares", (finishes: Set<string | undefined>) => {
      assert.ok(finishes.has("colouredMarble"), "Lares enclosure walls carry coloured marble veneer");
      assert.ok(finishes.has("sectile"), "Lares court floor uses opus sectile");
      assert.ok(finishes.has("whiteMarble"), "Lares keeps white Luna marble columns and trim");
    }],
    ["Forum Baths", (finishes: Set<string | undefined>) => {
      assert.ok(finishes.has("incertum"), "Forum Baths street wing shows opus incertum");
      assert.ok(finishes.has("yellowTuff"), "Forum Baths street wing shows golden yellow tuff courses");
      assert.ok(finishes.has("latericium"), "Forum Baths street wing includes brick bonding course");
    }],
  ] as const) {
    const b = map.buildings.find((lot) => !lot.hidden && lot.name === name)!;
    const m = citySolids();
    m.finishes = buildingFinishes("pompeii", b)?.palette;
    mapLandmark(map, b)!.draw(m, map, b);
    check(new Set(m.faces.map((f) => f.paint.finish)));
  }
});
