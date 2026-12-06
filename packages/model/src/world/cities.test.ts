import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_FORMAT, cityProjection, parseCityDefinition } from "./cities.ts";
import { insideRing, parseCityAreas, polygonCentre, projectAreas } from "./city-areas.ts";

const city = {
  format: CITY_FORMAT, id: "testville", name: "Testville", layout: "testville", skin: "city", behavior: "modern-city", climate: "temperate",
  map: { origin: [50, 10], fetch: [[49.99, 9.99, 50.01, 10.01]], clip: "extent", maxBytes: 1_000_000 },
  arrival: [50, 10], numbering: [50.001, 10], quarters: [[50, 10]],
  labels: { aliases: {}, skip: "^parking" }, anchors: { hall: { building: "Town Hall" } },
  typologies: [{ id: "row", program: "narrow-house", when: { builtBefore: 1900 } }],
  landmarks: { hall: "testville/hall" }, transport: { tram: false, bus: true }, night: { windows: [] },
};

test("a city's configuration parses and names its own folder", () => {
  assert.equal(parseCityDefinition(city, "testville").name, "Testville");
  assert.equal(parseCityDefinition({ ...city, timeZone: "Europe/Berlin" }, "testville").timeZone, "Europe/Berlin");
  assert.throws(() => parseCityDefinition({ ...city, timeZone: "Mars/Olympus" }, "testville"), /IANA time zone/);
  assert.throws(() => parseCityDefinition(city, "elsewhere"), /declares id testville/);
  assert.throws(() => parseCityDefinition({ ...city, typologies: [{ id: "row", program: "igloo", when: {} }] }));
});

test("the projection is metres over the street unit about the origin, and configuration points snap to the map's grid", () => {
  const projection = cityProjection([52.3731, 4.8929]);
  assert.deepEqual(projection.project(52.3731, 4.8929), [0, -0]);
  const [lat, lon] = projection.unproject(214, -222);
  const [x, z] = projection.project(lat, lon);
  assert.ok(Math.abs(x - 214) < 1e-9 && Math.abs(z + 222) < 1e-9);
  assert.deepEqual(projection.point([Number(lat.toFixed(6)), Number(lon.toFixed(6))]), [214, -222]);
});

test("areas parse, project and answer where a point is", () => {
  const square = (id: string, role: string, d: number) => ({ type: "Feature", id, properties: { role, name: id },
    geometry: { type: "Polygon", coordinates: [[[10 - d, 50 - d], [10 + d, 50 - d], [10 + d, 50 + d], [10 - d, 50 + d], [10 - d, 50 - d]]] } });
  const areas = parseCityAreas({ type: "FeatureCollection", features: [square("all", "extent", .01), square("old-town", "district", .002)] });
  const [extent, district] = projectAreas(areas, cityProjection([50, 10]));
  assert.ok(extent && district && insideRing(district.at, extent.ring) && insideRing([0, 0], district.ring));
  assert.ok(!insideRing([1000, 0], district.ring));
  assert.deepEqual(polygonCentre([[0, 0], [2, 0], [2, 2], [0, 2]]), [1, 1]);
  assert.throws(() => parseCityAreas({ type: "FeatureCollection", features: [square("a", "district", 1), square("a", "district", 1)] }), /Duplicate/);
  assert.throws(() => parseCityAreas({ type: "FeatureCollection", features: [{ ...square("n", "neighbourhood", 1),
    properties: { role: "neighbourhood", name: "n", district: "missing" } }] }), /names no district/);
});
