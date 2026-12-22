import assert from "node:assert/strict";
import { test } from "vitest";
import { homeFinish } from "./city-home-finishes.ts";
import { homePlan, typologyOf } from "./city-map-homes.ts";
import { cityById } from "./city-registry.ts";
import { cityMap } from "./city-map-data.ts";
import { PEOPLE_SCALE, RESIDENT_SCALE } from "./city-map-levels.ts";
import { bodyScale, footprintGrid } from "../../../shared/layout/index.ts";
import { validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/cities/index.ts";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";

const map = cityMap("berlin"), berlin = cityById("berlin"), visits = mapVisits(map, new Set());

test("Berlin housing typologies cover Altbau, Plattenbau and postwar infill with deterministic rooms and finishes", () => {
  const homes = map.buildings.filter((b) => b.use === "house" && !b.outline && !b.hidden && (b.rings[0]?.length ?? 0) >= 3);
  const found = new Map<string, number>();
  const sampleNames = new Map<string, Set<string>>();
  for (const b of homes) {
    const typology = typologyOf(berlin, b);
    if (!typology) continue;
    found.set(typology.id, (found.get(typology.id) ?? 0) + 1);
    if ((sampleNames.get(typology.id)?.size ?? 0) < 8) {
      const grid = footprintGrid({ rings: b.rings, door: b.rings[0]![0]!, base: .34, eave: b.top, kind: "house", scale: RESIDENT_SCALE });
      const plan = homePlan(berlin, b, grid);
      if (plan) {
        const names = sampleNames.get(typology.id) ?? new Set<string>();
        for (const r of plan.floors.flat()) names.add(r.name);
        sampleNames.set(typology.id, names);
      }
    }
  }
  for (const id of ["gruenderzeit-altbau", "plattenbau-wbs70", "postwar-infill"]) {
    assert.ok((found.get(id) ?? 0) > 50, id + " count " + found.get(id));
    assert.ok(homeFinish(id), id + " has skin interior finish");
  }
  assert.ok(sampleNames.get("gruenderzeit-altbau")?.has("Salon"), "Altbau has Salon");
  assert.ok(sampleNames.get("plattenbau-wbs70")?.has("Sanitärzelle"), "Plattenbau has Sanitaerzelle");
  assert.ok(sampleNames.get("postwar-infill")?.has("Wohnküche"), "Postwar infill has Wohnkueche");

  const altbau = homes.find((b) => typologyOf(berlin, b)?.id === "gruenderzeit-altbau" && b.top > 5);
  assert.ok(altbau);
  const opened = visits.open(mapBuildingId(altbau.index));
  assert.ok(opened && opened.building.finish, "opened Altbau carries its Berlin finish");
});

// Rooms that do not fit under their house's roof shrink, and the people and furniture inside with them.
test("every Berlin household lives in a house that holds its rooms, at 80 percent of life size or more", () => {
  for (const society of [berlinSociety(), ...["berlin-alexanderplatz", "scene-brewed-awakening"].map((id) => registryDocument("society/" + id))]) {
    const homes = cityMapLayout(validateSociety(society)).placed.filter(({ site, footprint }) => site.place.kind === "house" && footprint);
    assert.ok(homes.length >= 3);
    for (const { site, footprint } of homes) {
      const size = bodyScale(footprint!.frame.layout) / PEOPLE_SCALE;
      assert.ok(size >= .8, `${site.place.id} in house ${site.building?.index} is drawn at ${Math.round(size * 100)} percent of life size`);
    }
  }
});
