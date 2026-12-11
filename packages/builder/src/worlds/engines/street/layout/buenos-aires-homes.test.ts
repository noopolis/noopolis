import assert from "node:assert/strict";
import { test } from "vitest";
import { applyBlueprint, emptySociety } from "@noopolis/model";
import { loadWorkingMap } from "./city-paged.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { homePlan, typologyOf } from "./city-map-homes.ts";
import { cityById } from "./city-registry.ts";
import { cityRoofStyle } from "./city-roof-style.ts";
import { eaveOf } from "./city-map-places.ts";
import type { MapBuilding } from "./city-map-data.ts";
import { homeFinish } from "./city-home-finishes.ts";

const city = cityById("buenos-aires");
test("Almagro connects to its own street network when the Obelisco is outside the working pages", async () => {
  const project = emptySociety("Buenos Aires");
  applyBlueprint(project, project, city.id);
  project.mapArea = { area: "almagro" };
  await loadWorkingMap(city, project);
  const layout = cityMapLayout(project);
  assert.ok(city.arrival[0] > layout.map.bounds[1]);
  assert.ok(layout.streetPaths);
});

function building(lat: number, lon: number, height: number, width = 5): MapBuilding {
  const [east, south] = city.projection.point([lat, lon]);
  return {
    centre: [east, south], box: [east, east + width, south, south + 10],
    rings: [[[east, south], [east + width, south], [east + width, south + 10], [east, south + 10]]],
    top: height / 2.4, base: 0, index: 17, use: "house", roof: "unknown", year: 0,
  };
}

test("barrio and measured envelope choose local homes, but a mapped roof wins", () => {
  for (const [lot, id, roof] of [
    [building(-34.63919, -58.36261, 8), "conventillo", "gabled"],
    [building(-34.589, -58.397, 11), "petit-hotel", "mansard"],
    [building(-34.609, -58.385, 22), "renta-francesa", "mansard"],
    [building(-34.608, -58.421, 22), "torre-portena", "flat"],
    [building(-34.608, -58.421, 11), "propiedad-horizontal", "flat"],
  ] as const) {
    assert.equal(typologyOf(city, lot)?.id, id);
    assert.ok(homeFinish(id));
    assert.equal(cityRoofStyle(city, lot, lot), roof);
    if (roof === "mansard") assert.ok(eaveOf(lot, city.id) < lot.top);
    assert.equal(cityRoofStyle(city, { ...lot, roof: "flat" }, lot), "flat");
  }
});

test("a one-storey casa chorizo opens rooms along one tiled side patio", () => {
  const home = homePlan(city, building(-34.608, -58.421, 4, 3.5), { rows: 2, cells: 4, storeys: 1 });
  assert.equal(home?.type, "casa-chorizo");
  assert.equal(home.rows, 1);
  assert.ok(home.fixtures);
  assert.deepEqual(home.floors[0]?.map(each => each.name), ["Sala", "Dormitorio", "Cocina", "Baño"]);
});
