// A group added to a city on its map moves into the real building chosen for it from the add form's list, and that
// building leaves the list.
import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { buildingLabel, mapBuildingChoice, mapBuildingChoices } from "./city-map-choices.ts";
import { cityMapLayout } from "./city-map-layout.ts";

test("a household moves into the home chosen for it, which then leaves the list", { timeout: 60000 }, () => {
  const project = validateSociety(amsterdamSociety());
  cityMapLayout(project);
  const homes = mapBuildingChoices(project, "home");
  assert.equal(homes.length, 60);
  assert.ok(homes.every((home, i) => i === 0 || home.distance >= homes[i - 1]!.distance), "nearest first");
  const taken = new Set([...cityMapLayout(project).sites.values()].flatMap((site) => site.building ? [site.building.index] : []));
  assert.ok(homes.every((home) => !taken.has(home.index)), "only free buildings");
  const chosen = homes[7]!;
  assert.match(buildingLabel(chosen), /^\S.* on \S/);

  const street = chosen.street!;
  const onStreet = mapBuildingChoices(project, "home", street.toLowerCase(), 500);
  assert.ok(onStreet.length > 0 && onStreet.every((home) => [home.street, home.title, home.area].some((text) => text?.toLowerCase().includes(street.toLowerCase()))));

  const next = structuredClone(project);
  next.teams.push({ ...teamFields("de-vries-family", "de Vries family", project.rootGroupId ?? null, "gold"), groupType: "Household", mapBuilding: chosen.index });
  const site = cityMapLayout(validateSociety(next)).sites.get("de-vries-family");
  assert.equal(site?.building?.index, chosen.index);
  assert.ok(!mapBuildingChoices(next, "home", "", 5000).some((home) => home.index === chosen.index));
  assert.equal(mapBuildingChoice(next, chosen.index)?.title, chosen.title);

  const work = mapBuildingChoices(project, "work", "", 20);
  assert.ok(work.length === 20 && work.every((each) => each.title));
});
