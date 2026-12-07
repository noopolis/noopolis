// Every AD 320 Imperial Rome landmark builder draws non-empty geometry onto its baked footprint,
// produces a valid interior plan where declared, and both roman-domus and roman-insula home
// typologies lay out rooms and resolve interior finishes.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { homeFinish } from "./city-home-finishes.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { typologyOf } from "./city-map-homes.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { cityById } from "./city-registry.ts";
import { romeSociety } from "../../../../simulation/catalog/index.ts";
import { cityMapLayout } from "./city-map-layout.ts";

test("all 16 AD 320 Rome landmarks draw valid geometry and interiors", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const entries = Object.entries(city.definition.landmarks);
  assert.equal(entries.length, 16);

  for (const [areaId, builderKey] of entries) {
    const area = city.areas.find((a) => a.id === areaId && a.role === "landmark");
    assert.ok(area, "missing area for " + areaId);
    const building = map.buildings.find((b) => b.name === area.name && mapLandmark(map, b));
    assert.ok(building, "missing mapped building for " + areaId + " (" + area.name + ")");
    const builder = landmarkBuilders[builderKey];
    assert.ok(builder, "missing builder " + builderKey);

    const mesh = citySolids();
    const top = builder.draw(mesh, map, building);
    assert.ok(Number.isFinite(top) && top > 2, `${areaId} top=${top}`);
    assert.ok(mesh.vertexCount > 36, `${areaId} vertexCount=${mesh.vertexCount}`);
    if (builder.plan) {
      const plan = builder.plan(map, building, [[{ name: "Hall", type: "office", people: [] }]]);
      assert.ok(plan.floors.length >= 1, `${areaId} floors`);
      assert.ok(plan.floors.every((f) => f.length >= 1), `${areaId} rooms`);
    }
  }
});

test("Roman domus and insula typologies match baked homes and produce multi-room plans", () => {
  const city = cityById("rome");
  const map = cityMap("rome");
  const homes = map.buildings.filter((b) => b.use === "house" && !b.outline && !b.hidden);
  const byType = new Map<string, number>();
  for (const b of homes) {
    const t = typologyOf(city, b);
    if (t) byType.set(t.id, (byType.get(t.id) ?? 0) + 1);
  }
  assert.ok((byType.get("roman-domus") ?? 0) > 100, "domus count");
  assert.ok((byType.get("roman-insula") ?? 0) > 500, "insula count");
  assert.ok(homeFinish("roman-domus"));
  assert.ok(homeFinish("roman-insula"));

  const project = romeSociety();
  const layout = cityMapLayout(project);
  const homeSites = layout.placed.filter((p) => p.site.place.kind === "house");
  assert.equal(homeSites.length, 16);
  let dressed = 0;
  for (const placed of homeSites) {
    assert.ok(placed.footprint, placed.site.place.id + " footprint");
    const floors = placed.footprint.floors();
    assert.ok(floors.length >= 1 && floors[0]!.length >= 1, placed.site.place.id + " rooms");
    if (placed.finish) dressed++;
  }
  assert.ok(dressed >= 10, `expected >= 10 dressed Roman homes, got ${dressed}`);
});
