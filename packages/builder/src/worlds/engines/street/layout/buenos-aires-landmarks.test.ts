import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, inFootprint, planFootprint, pointInRing } from "../../../shared/layout/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { streetDistance } from "./buenos-aires-landmark-kit.ts";
import { buenosAiresLandmarks } from "./buenos-aires-landmark-builders.ts";
import { wedgeTip } from "./buenos-aires-landmark-raggio.ts";
import { frontSide } from "./buenos-aires-landmark-san-carlos.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import { landmarkFootprint } from "./city-landmark-types.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityById } from "./city-registry.ts";

const ID = "buenos-aires-almagro";
const map = cityMap(ID), city = cityById(ID);
const landmarkBuilding = (area: { name: string; at: Point2 }): MapBuilding | undefined =>
  map.buildings.find((b) => b.name === area.name && !b.hidden && b.partOf === undefined) ??
  map.buildings.find((b) => !b.name && !b.hidden && b.partOf === undefined && inFootprint(area.at, b.rings));
const entries = (): [string, MapBuilding][] => Object.entries(city.definition.landmarks).map(([area, key]) =>
  [key, landmarkBuilding(city.areas.find((a) => a.id === area && a.role === "landmark")!)!]);

// What sources give: the basilica's spire and cross at 64 m (its dome and María Auxiliadora at 45 m); Raggio's ground
// floor, seven storeys and cupola; Las Violetas' café and three storeys over it. Jesús Sacramentado's spire is drawn
// to the height of its neighbours' towers, as no source gives it.
const HEIGHTS_M: Readonly<Record<string, [number, number]>> = {
  "buenos-aires-almagro/san-carlos": [62, 66],
  "buenos-aires-almagro/palacio-raggio": [36, 42],
  "buenos-aires-almagro/jesus-sacramentado": [38, 46],
  "buenos-aires-almagro/las-violetas": [15, 19],
};

test("Almagro's four landmarks resolve from city.json and areas.geo.json onto their mapped buildings", () => {
  const found = entries();
  assert.equal(found.length, 4);
  for (const [key, b] of found) {
    assert.ok(buenosAiresLandmarks[key], "builder " + key);
    assert.ok(b, "map building for " + key);
    assert.equal(mapLandmark(map, b), buenosAiresLandmarks[key], key + " is found by the map");
  }
});

test("each Almagro landmark draws finite faces to its real height and stays under its declared top", () => {
  for (const [key, b] of entries()) {
    const landmark = buenosAiresLandmarks[key]!, m = citySolids(), top = landmark.draw(m, map, b);
    assert.ok(m.faces.length > 200, key + " is modelled in detail (" + m.faces.length + " faces)");
    let maxY = 0;
    for (const face of m.faces) for (const p of face.points) {
      assert.ok(p.every(Number.isFinite), key + " finite vertex");
      maxY = Math.max(maxY, p[1]!);
    }
    const [low, high] = HEIGHTS_M[key]!, metres = maxY * CITY_UNIT;
    assert.ok(metres >= low && metres <= high, key + " reaches " + metres.toFixed(1) + " m");
    assert.ok(maxY <= landmark.top! + 1e-6 && top <= landmark.top! + 1e-6, key + " stays under its top");
  }
});

test("the basilica's tower and Jesús Sacramentado's stand at the end of the nave facing their front streets", () => {
  const byKey = new Map(entries());
  for (const [key, streets] of [["buenos-aires-almagro/san-carlos", ["Avenida Hipólito Yrigoyen", "Hipólito Yrigoyen"]],
    ["buenos-aires-almagro/jesus-sacramentado", ["Avenida Corrientes"]]] as const) {
    const ring = byKey.get(key)!.rings[0]!, f = landmarkFrame(ring), s = frontSide(map, ring, streets);
    assert.ok(streetDistance(map, f.at(s * f.halfU, 0), streets) < streetDistance(map, f.at(-s * f.halfU, 0), streets), key);
  }
});

test("Palacio Raggio's cupola stands over the rounded tip where Rivadavia and Hipólito Yrigoyen meet", () => {
  const b = map.buildings.find((x) => x.name === "Palacio Raggio")!, tip = wedgeTip(b.rings[0]!);
  const xs = b.rings[0]!.map((p) => p[0]);
  // The wedge narrows to the west, where the two avenues join.
  assert.ok(tip.at[0] < (Math.min(...xs) + Math.max(...xs)) / 2, "tip at the west end");
  assert.ok(inFootprint(tip.at, b.rings), "cupola over the building");
  assert.ok(streetDistance(map, tip.at, ["Avenida Rivadavia"]) < 12 && streetDistance(map, tip.at, ["Avenida Hipólito Yrigoyen", "Hipólito Yrigoyen"]) < 12);
});

test("Palacio Raggio decks the rounded tip on an upper storey and leaves the flat's floor to the interior", () => {
  const b = map.buildings.find((x) => x.name === "Palacio Raggio")!;
  const landmark = buenosAiresLandmarks["buenos-aires-almagro/palacio-raggio"]!;
  const m = citySolids();
  landmark.draw(m, map, b);
  const home = landmark.home!(map, b);
  const y = home.levels[3]!;
  const tip = wedgeTip(b.rings[0]!).at;
  const wing = home.rings![0]!.reduce((s, p) => [s[0] + p[0], s[1] + p[1]] as Point2, [0, 0] as Point2);
  const mid: Point2 = [wing[0] / home.rings![0]!.length, wing[1] / home.rings![0]!.length];
  const decked = (p: Point2): boolean => m.faces.some((face) => {
    const ys = face.points.map((q) => q[1] ?? 0);
    if (Math.abs((ys[0] ?? 0) - y) > 0.05 || ys.some((v) => Math.abs(v - (ys[0] ?? 0)) > 0.02)) return false;
    return pointInRing(p, face.points.map((q) => [q[0] ?? 0, q[2] ?? 0] as Point2));
  });
  assert.ok(!inFootprint(tip, home.rings!), "the cupola stands outside the flat");
  assert.ok(decked(tip), "the open storey has a floor under the cupola");
  assert.equal(decked(mid), false, "the shell does not pave the flat, so its stair opening stays open");
});

test("each Almagro landmark plans its floors with fixtures and labels inside the footprint", () => {
  for (const [key, b] of entries()) {
    const own = buenosAiresLandmarks[key]!.plan(map, b, []);
    const { frame, floors } = planFootprint({ rings: b.rings, door: b.rings[0]![0]!, base: .34, eave: own.eave,
      kind: b.use === "house" ? "house" : "office", scale: RESIDENT_SCALE, rows: 2, ...landmarkFootprint(own) });
    assert.equal(floors.length, own.storeys, key);
    assert.ok(floors.every((rooms) => rooms.length > 0), key + " floors hold rooms");
    const fixtures = frame.fixtures ?? [];
    assert.equal(fixtures.length, own.storeys, key + " fixtures a floor");
    assert.ok(fixtures.some((f) => f.faces.length) && fixtures.every((f) => f.labels.length), key + " fixtures and labels");
    for (const face of fixtures.flatMap((f) => f.faces)) for (const p of face.points)
      assert.ok([[0, 0], [.5, 0], [-.5, 0], [0, .5], [0, -.5]].some(([dx = 0, dz = 0]) => inFootprint([p[0]! + dx, p[2]! + dz], frame.rings)), key + " fixture inside");
  }
});
