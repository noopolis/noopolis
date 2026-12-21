import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import {
  citySolids, fixtureSheet, FLOOR, floorInWorld, MODEL_PER_METRE, PERSON_HEIGHT_M, PERSON_MODEL_HEIGHT,
  streetLocator, streetNavigation, withStandIns, type FixtureName,
} from "../../../shared/layout/index.ts";
import { kitchenRun, fridge } from "../../../shared/layout/kitchen-detail.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";

// Convert a world-unit vertical span into real metres (CITY_UNIT metres per world unit).
const metres = (worldUnits: number): number => worldUnits * CITY_UNIT;

test("Almagro kitchens and bathrooms match real metre heights against standing adults (Nico, Diego, Mara)", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);

  const ranges: Readonly<Record<string, readonly [number, number]>> = {
    "cooker-60": [.85, .95],
    "base-60": [.85, .95],
    "sink-60": [1.10, 1.25],
    fridge: [1.65, 1.95],
    basin: [1.70, 1.95],
    toilet: [.72, .86],
  };

  for (const placeId of ["home-nico", "home-vega", "home-mara-julian"]) {
    const home = city.places.get(placeId)!;
    const floor = floorInWorld(home.building, home.floor);
    const adultHeightM = PERSON_MODEL_HEIGHT * floor.sy * CITY_UNIT;
    assert.ok(Math.abs(adultHeightM - PERSON_HEIGHT_M) < .05, `${placeId} adult height ${adultHeightM.toFixed(3)} m`);

    for (const f of floor.fixtures ?? []) {
      const range = ranges[f.name];
      if (!range) continue;
      const drawnM = metres(fixtureSheet(f.name as FixtureName).size[1]! * f.scale[1]!);
      assert.ok(
        drawnM >= range[0] && drawnM <= range[1],
        `${placeId} ${f.name} height ${drawnM.toFixed(3)} m outside [${range[0]}, ${range[1]}] m (adult ${adultHeightM.toFixed(2)} m)`,
      );
      if (f.name === "cooker-60") {
        assert.ok(adultHeightM / drawnM > 1.75, `${placeId} adult (${adultHeightM.toFixed(2)} m) must stand well above cooker (${drawnM.toFixed(2)} m)`);
      }
    }

    // Stove worktop rest tag matches the drawn cooker height in the resident's scale.
    const cook = home.members.find((m) => m.id === "nico" || m.id === "diego" || m.id === "julian")!;
    const cookMin = cook.id === "nico" ? 7 * 60 + 12 : cook.id === "diego" ? 7 * 60 + 22 : 7 * 60 + 45;
    const spot = locate.houseSpot(placeId, cook.id, cookMin);
    if (spot?.rest?.kind === "stove") {
      const topM = metres(spot.rest.top ?? 0);
      assert.ok(topM >= .85 && topM <= .98, `${placeId} ${cook.id} stove rest top ${topM.toFixed(3)} m`);
    }
  }
});

test("procedural fallback kitchen counter and fridge match metric kit heights", () => {
  const m = citySolids();
  withStandIns(() => {
    kitchenRun(m, { x: 0, back: -2, length: 2.4, sink: true, hob: true, carcass: "#85a39a", worktop: "#eddfc5" });
    fridge(m, -1.6, -2, .7, 1.7, .7);
  });
  // Counter worktop (excluding tap/kettle/fridge): top around FLOOR + 0.90 * MODEL_PER_METRE.
  const counterTops = m.faces
    .filter((f) => f.points.every((p) => p[0]! > -1.25 && p[0]! < 1.25))
    .flatMap((f) => f.points.map((p) => (p[1]! - FLOOR) / MODEL_PER_METRE));
  const worktop = counterTops.filter((y) => y > .82 && y < .98);
  assert.ok(worktop.length > 0, `fallback worktop should be near 0.90 m, got max ${Math.max(...counterTops).toFixed(3)} m`);
  const fridgeMax = Math.max(
    ...m.faces
      .filter((f) => f.points.every((p) => p[0]! < -1.2))
      .flatMap((f) => f.points.map((p) => (p[1]! - FLOOR) / MODEL_PER_METRE)),
  );
  assert.ok(fridgeMax >= 1.65 && fridgeMax <= 1.85, `fallback fridge height ${fridgeMax.toFixed(3)} m`);
});
