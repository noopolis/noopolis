import { test } from "vitest";
import assert from "node:assert/strict";
import { emptySociety, teamFields } from "../project/model.ts";
import { resolvePlaceAffordances } from "../project/place-purposes.ts";
import type { Society } from "../project/schema.ts";
import { validateSociety } from "../project/validation.ts";
import { blueprintRegistry, knownBlueprint } from "./blueprints.ts";
import { resolvedLayout } from "./axes.ts";
import { editDistrict } from "./districts.ts";
import { isStreetLayout, knownLayout, layoutEngine, layoutRegistry, layoutRules } from "./layouts.ts";

const town = (): Society => {
  const s = emptySociety("Town");
  s.projectType = "society";
  s.sceneRenderer = "city";
  s.teams.push({ ...teamFields("north", "North"), mapSymbol: "district" });
  s.districts = [{ id: "north", polityId: "council" }];
  s.polities = [{ id: "council", name: "Council" }];
  s.places = [
    { id: "well", districtId: "north", kind: "well", affordances: [] },
    { id: "market", districtId: "north", kind: "market", use: "market" },
  ];
  s.corridors = [{ id: "lane", fromPlaceId: "well", toPlaceId: "north", kind: "lane" }];
  return s;
};
const rejects = (edit: (s: Society) => void): void => {
  const s = town();
  edit(s);
  assert.throws(() => validateSociety(s), /invalid society design/);
};

test("layouts are their own registry: street and non-street layouts with their engines", () => {
  assert.deepEqual(layoutRegistry.all.map((layout) => layout.id), layoutRules.map((rule) => rule.id));
  assert.deepEqual(layoutRegistry.all.filter((layout) => isStreetLayout(layout.id)).map((layout) => layout.id),
    layoutRules.filter((rule) => rule.engine === "street").map((rule) => rule.id));
  assert.deepEqual(["building", "hierarchy", "graph"].map(layoutEngine), ["building", "hierarchy", "hierarchy"]);
  assert.equal(knownLayout("tokyo"), true);
  assert.equal(knownLayout("atlantis"), false);
  assert.equal(knownBlueprint("berlin"), true);
  assert.deepEqual(blueprintRegistry.get("tokyo"), { id: "tokyo", layout: "tokyo", skin: "tokyo", behavior: "behavior/tokyo-transit" });
});

test("districts, places and corridors validate as one normalized graph", () => {
  const s = validateSociety(town());
  assert.deepEqual(resolvePlaceAffordances(s, "well"), [], "an explicit [] offers nothing");
  assert.ok(resolvePlaceAffordances(s, "market").some((affordance) => affordance.satisfies.includes("shopping")));
});

test("invalid corridor endpoints, districts and places fail validation", () => {
  rejects((s) => { s.corridors = [{ id: "lane", fromPlaceId: "well", toPlaceId: "nowhere", kind: "lane" }]; });
  rejects((s) => { s.corridors = [{ id: "lane", fromPlaceId: "ghost", toPlaceId: "well", kind: "lane" }]; });
  rejects((s) => { s.places?.push({ id: "inn", districtId: "south", kind: "inn" }); });
  rejects((s) => { s.places?.push({ id: "north", districtId: "north", kind: "inn" }); });
  rejects((s) => { s.districts = [{ id: "north", realmId: "underworld" }]; });
  rejects((s) => { s.districts = [{ id: "north", polityId: "senate" }]; });
  rejects((s) => { s.districts = [{ id: "north", layout: "atlantis" }]; });
  rejects((s) => { s.worldLayout = "atlantis"; });
  rejects((s) => { s.sceneRenderer = "atlantis"; });
  rejects((s) => { s.blueprint = "atlantis"; });
});

test("editing a district sets and clears its realm, polity and overrides", () => {
  const s = town();
  const north = s.teams[0]!;
  editDistrict(s, "north", { polityId: "council", layout: "amsterdam", skin: "tokyo" });
  assert.deepEqual(s.districts, [{ id: "north", polityId: "council", layout: "amsterdam", skin: "tokyo" }]);
  assert.equal(resolvedLayout(s, north), "amsterdam");
  editDistrict(s, "north", { polityId: "", layout: "", skin: "" });
  assert.deepEqual(s.districts, [{ id: "north" }], "a district holding places keeps its record");
  assert.equal(resolvedLayout(s, north), "city");
  delete s.places;
  delete s.corridors;
  editDistrict(s, "north", {});
  assert.equal(s.districts, undefined);
  validateSociety(s);
});
