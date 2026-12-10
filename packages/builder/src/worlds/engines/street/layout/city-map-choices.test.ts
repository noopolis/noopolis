// A group added to a city on its map moves into the real building chosen for it from the building list, and that
// building leaves the list. The list tells its buildings apart by address, and finds one by it.
import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { buildingDetail, buildingDistance, buildingLabel, freeMapBuildings, mapBuildingChoice, mapBuildingChoices } from "./city-map-choices.ts";
import { cityMapLayout } from "./city-map-layout.ts";

test("a household moves into the home chosen for it, which then leaves the list", { timeout: 60000 }, () => {
  const project = validateSociety(amsterdamSociety());
  cityMapLayout(project);
  const homes = mapBuildingChoices(project, "home");
  assert.equal(homes.length, 60);
  assert.ok(homes.every((home, i) => i === 0 || home.distance >= homes[i - 1]!.distance), "nearest first");
  const taken = new Set([...cityMapLayout(project).sites.values()].flatMap((site) => site.building ? [site.building.index] : []));
  assert.ok(homes.every((home) => !taken.has(home.index)), "only free buildings");
  const chosen = homes.find((home) => home.number)!;
  assert.equal(buildingLabel(chosen), chosen.street + " " + chosen.number);
  // No two of the listed homes read the same.
  const shown = homes.slice(0, 40).map((home) => buildingLabel(home) + " | " + buildingDetail(home));
  assert.equal(new Set(shown).size, shown.length, shown.join("\n"));
  assert.ok(homes.slice(0, 40).filter((home) => home.number).length >= 30, "most listed homes have an address");
  // Searching an address finds that house.
  const byAddress = mapBuildingChoices(project, "home", buildingLabel(chosen), 500);
  assert.ok(byAddress.some((home) => home.index === chosen.index));
  const free = freeMapBuildings(project, "home");
  assert.ok(homes.every((home) => free.has(home.index)) && [...taken].every((index) => !free.has(index)));

  const street = chosen.street!;
  const onStreet = mapBuildingChoices(project, "home", street.toLowerCase(), 500);
  assert.ok(onStreet.length > 0 && onStreet.every((home) => [home.street, home.title, home.area].some((text) => text?.toLowerCase().includes(street.toLowerCase()))));

  const next = structuredClone(project);
  next.teams.push({ ...teamFields("de-vries-family", "de Vries family", project.rootGroupId ?? null, "gold"), groupType: "Household", mapBuilding: chosen.index });
  const site = cityMapLayout(validateSociety(next)).sites.get("de-vries-family");
  assert.equal(site?.building?.index, chosen.index);
  assert.ok(!mapBuildingChoices(next, "home", "", 5000).some((home) => home.index === chosen.index));
  assert.equal(mapBuildingChoice(next, chosen.index)?.title, chosen.title);
  assert.equal(mapBuildingChoice(next, chosen.index)?.number, chosen.number);

  const work = mapBuildingChoices(project, "work", "", 20);
  assert.ok(work.length === 20 && work.every((each) => each.title));
  // A search names the kind of place, and each result says what kind it is.
  const cafes = mapBuildingChoices(project, "work", "cafe", 20), schools = mapBuildingChoices(project, "work", "school", 20);
  assert.ok(cafes.length > 0 && cafes.every((each) => each.use === "shop" && buildingDetail(each).includes("Shop or cafe") || each.title.toLowerCase().includes("cafe")));
  assert.ok(schools.length > 0 && schools.every((each) => each.use === "civic" || each.title.toLowerCase().includes("school")));
  // Near a chosen building, the nearest come first, and each says how far it is.
  const far = mapBuildingChoices(project, "work", "", 40).at(-1)!;
  const near = mapBuildingChoices(project, "work", "", 5, far.index);
  assert.ok(near.every((each, i) => i === 0 || each.distance >= near[i - 1]!.distance));
  assert.ok(near[0]!.distance < far.distance);
  assert.match(buildingDistance(near[0]!), /^\d+ m$/);
});
