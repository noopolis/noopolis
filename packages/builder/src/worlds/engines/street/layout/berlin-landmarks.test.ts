import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, inFootprint, planFootprint } from "../../../shared/layout/index.ts";
import type { Point2, PlaceFrame } from "../../../shared/layout/index.ts";
import { berlinLandmarks } from "./berlin-landmark-builders.ts";
import { landmarkFootprint } from "./city-landmark-types.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { cityById } from "./city-registry.ts";

const map = cityMap("berlin");
const city = cityById("berlin");
const metres = (units: number): number => units * CITY_UNIT;
const named = (name: string): MapBuilding => map.buildings.find((b) => b.name === name && !b.hidden && b.partOf === undefined)!;
// A landmark OpenStreetMap leaves unnamed (the Leipziger Straße high-rise) is the building its area's point stands in.
const landmarkBuilding = (area: { name: string; at: Point2 }): MapBuilding => named(area.name) ??
  map.buildings.find((b) => !b.name && !b.hidden && b.partOf === undefined && inFootprint(area.at, b.rings))!;

const onPlan = (frame: PlaceFrame, [x, z]: Point2, slack = .35): boolean =>
  [[0, 0], [slack, 0], [-slack, 0], [0, slack], [0, -slack]].some(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], frame.rings));

const REAL_HEIGHTS_M: Readonly<Record<string, number>> = {
  "berlin/brandenburger-tor": 26,
  "berlin/reichstag": 47,
  "berlin/fernsehturm": 368,
  "berlin/berliner-dom": 98,
  "berlin/rotes-rathaus": 77,
  "berlin/marienkirche": 90,
  "berlin/altes-museum": 23.6,
  "berlin/konzerthaus": 32.4,
  "berlin/hauptbahnhof": 46,
  "berlin/neues-museum": 30.5,
  "berlin/alte-nationalgalerie": 27.2,
  "berlin/pergamonmuseum": 30.2,
  "berlin/bode-museum": 39.5,
  "berlin/james-simon-galerie": 16.2,
  "berlin/neue-synagoge": 50.2,
  "berlin/pressehaus": 54,
  "berlin/mossehaus": 25,
  // The 79 m tower and the paper's board standing on its roof.
  "berlin/leipziger-hochhaus": 87,
};

test("all 18 Berlin landmarks resolve from city.json and areas.geo.json onto baked buildings", () => {
  const entries = Object.entries(city.definition.landmarks);
  assert.equal(entries.length, 18);
  assert.equal(Object.keys(berlinLandmarks).length, 18);
  for (const [areaId, key] of entries) {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark");
    assert.ok(area, "missing area " + areaId);
    const landmark = berlinLandmarks[key];
    assert.ok(landmark, "missing builder " + key);
    const b = landmarkBuilding(area);
    assert.ok(b, "missing map building " + area.name);
  }
});

test("each Berlin landmark draws positive faces with finite coordinates and real-metre height", () => {
  for (const [areaId, key] of Object.entries(city.definition.landmarks)) {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark")!;
    const b = landmarkBuilding(area);
    const landmark = berlinLandmarks[key]!;
    const m = citySolids();
    const returnedTop = landmark.draw(m, map, b);
    assert.ok(m.faces.length > 10, key + " has faces (" + m.faces.length + ")");
    let maxY = 0;
    for (const face of m.faces) {
      for (const p of face.points) {
        assert.ok(p.length === 3 && p.every(Number.isFinite), key + " finite vertex");
        maxY = Math.max(maxY, p[1] ?? 0);
      }
    }
    const drawnM = metres(maxY), expectedM = REAL_HEIGHTS_M[key]!;
    assert.ok(Math.abs(drawnM - expectedM) <= expectedM * .06, key + " height " + drawnM.toFixed(1) + "m vs " + expectedM + "m");
    assert.ok(returnedTop > 0 && Number.isFinite(returnedTop), key + " returned finite top");
    if (landmark.top !== undefined) assert.ok(maxY <= landmark.top + 1e-6, key + " stays under landmark.top");
  }
});

test("each Berlin landmark builds a valid interior plan with non-empty floors and walkable fixtures", () => {
  for (const [areaId, key] of Object.entries(city.definition.landmarks)) {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark")!;
    const b = landmarkBuilding(area);
    const landmark = berlinLandmarks[key]!;
    const own = landmark.plan(map, b, []);
    const door = b.rings[0]?.[0] ?? b.centre;
    const { frame, floors } = planFootprint({
      rings: b.rings, door, base: .34, eave: own.eave, kind: b.use === "house" ? "house" : "office",
      scale: RESIDENT_SCALE, rows: 2, ...landmarkFootprint(own),
    });
    assert.equal(floors.length, own.storeys, key + " storey count");
    for (let i = 0; i < floors.length; i++) {
      // A floor of fixtures alone (a roof terrace) has no rooms.
      if (frame.fixtures?.[i]?.faces.length && !own.floors[i]?.length && i < own.floors.length) continue;
      assert.ok((floors[i]?.length ?? 0) > 0, key + " floor " + i + " non-empty");
    }
    assert.ok(frame.fixtures && frame.fixtures.length === own.storeys, key + " fixtures per floor");
    let totalFaces = 0, totalLabels = 0;
    for (const floorFix of frame.fixtures) {
      totalFaces += floorFix.faces.length;
      totalLabels += floorFix.labels.length;
      for (const face of floorFix.faces) {
        for (const pt of face.points) {
          assert.ok(pt.every(Number.isFinite), key + " finite fixture vertex");
          assert.ok(onPlan(frame, [pt[0] ?? 0, pt[2] ?? 0], .5), key + " fixture inside footprint");
        }
      }
      for (const label of floorFix.labels) assert.ok(label.at.every(Number.isFinite), key + " finite label");
    }
    assert.ok(totalFaces > 0, key + " has fixture faces");
    assert.ok(totalLabels > 0, key + " has fixture labels");
  }
});
