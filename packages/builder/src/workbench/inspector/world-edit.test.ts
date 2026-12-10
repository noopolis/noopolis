import assert from "node:assert/strict";
import { test } from "vitest";
import { applyBlueprint, editDistrict, resolvedArtSet, resolvedLayout, resolvedSkin, sceneLayout, teamFields, validateSociety, type Society, type Team } from "@noopolis/model";
import { gridSociety } from "../../simulation/cities/index.ts";
import { streetDrawnProject } from "../../worlds/contract/index.ts";
import { applyWorldEdit, districtWorldBlocked, type WorldEdit } from "./world-edit.ts";

const ids = (s: Society): string[][] =>
  [s.people.map((p) => p.id), s.teams.map((t) => t.id), (s.outdoorPlaces ?? []).map((p) => p.id), s.people.flatMap((p) => p.teamIds)];
const custom = (edit: Partial<WorldEdit>): WorldEdit => ({ blueprint: "", layout: "", skin: "", ...edit });
// A group added to the project, as the sidebar adds one.
const group = (s: Society, id: string, fields: Partial<Team> = {}): Team => {
  const team = { ...teamFields(id, id, null, "blue"), ...fields };
  s.teams.push(team);
  return team;
};

test("applying Amsterdam to small and full grid cities sets layout and skin together and keeps every resident and place", () => {
  for (const households of [6, 20]) {
    const s = gridSociety(households);
    s.behavior = "behavior/modern-city";
    const before = ids(s), people = structuredClone(s.people);
    applyBlueprint(s, s, "amsterdam");
    assert.deepEqual([sceneLayout(s), resolvedSkin(s), resolvedArtSet(s), s.blueprint], ["amsterdam", "amsterdam", "amsterdam", "amsterdam"]);
    assert.deepEqual(ids(s), before, "residents, groups, memberships and place ids stay");
    assert.deepEqual(s.people, people);
    assert.equal(s.behavior, "behavior/modern-city", "a behavior of its own is kept");
    validateSociety(s);
  }
});

test("the world fields edit one axis at a time: City skin on the Amsterdam layout keeps modern art", () => {
  const s = gridSociety(6);
  applyWorldEdit(s, s, custom({ blueprint: "amsterdam" }));
  applyWorldEdit(s, s, custom({ layout: "amsterdam", skin: "city" }));
  assert.deepEqual([sceneLayout(s), resolvedSkin(s), resolvedArtSet(s)], ["amsterdam", "city", "modern"]);
  assert.equal(s.blueprint, undefined, "a mixed world carries no preset name");
  applyWorldEdit(s, s, custom({ layout: "amsterdam", skin: "tokyo", behavior: "behavior/historical-rome" }));
  assert.deepEqual([sceneLayout(s), resolvedArtSet(s), s.behavior], ["amsterdam", "tokyo", "behavior/historical-rome"]);
  applyWorldEdit(s, s, custom({ behavior: "" }));
  assert.deepEqual([s.worldLayout, s.sceneRenderer, s.behavior], [undefined, undefined, undefined], "empty choices clear");
});

test("a group keeps the world chosen in its Place tab", () => {
  const s = gridSociety(2);
  const created = group(s, "quay");
  applyWorldEdit(s, created, custom({ layout: "amsterdam", skin: "berlin" }));
  assert.deepEqual([created.worldLayout, created.sceneRenderer, resolvedLayout(s, created), resolvedArtSet(s, created)],
    ["amsterdam", "berlin", "amsterdam", "berlin"]);
  const preset = group(s, "quarter-6");
  applyWorldEdit(s, preset, custom({ blueprint: "amsterdam" }));
  assert.deepEqual([preset.worldLayout, preset.sceneRenderer, preset.blueprint], ["amsterdam", "amsterdam", "amsterdam"]);
});

test("clearing a district setting clears it, and clearing the group's own layout does too", () => {
  const s = gridSociety(2);
  delete s.districts;
  const district = group(s, "harbor", { mapSymbol: "district" });
  applyWorldEdit(s, district, custom({ layout: "amsterdam" }));
  editDistrict(s, district.id, { layout: "metropolis", skin: "tokyo", behavior: "behavior/historical-rome" });
  assert.deepEqual(s.districts, [{ id: "harbor", layout: "metropolis", skin: "tokyo", behavior: "behavior/historical-rome" }]);
  editDistrict(s, district.id, { layout: "", skin: "", behavior: "" });
  applyWorldEdit(s, district, custom({}));
  assert.equal(s.districts, undefined, "an emptied district record is removed");
  assert.equal(district.worldLayout, undefined, "an empty layout choice clears the group's own layout");
  assert.equal(resolvedLayout(s, district), "city");
  validateSociety(s);
});

test("the project settings lay a real-city world onto one of its areas, or back onto the whole map, and keeps a drawn one", () => {
  const s = gridSociety(6);
  applyWorldEdit(s, s, custom({ blueprint: "amsterdam", mapArea: "jordaan" }));
  assert.deepEqual(s.mapArea, { area: "jordaan" });
  validateSociety(s);
  s.mapArea = { polygon: [[52.37, 4.88], [52.38, 4.88], [52.38, 4.89]] };
  applyWorldEdit(s, s, custom({ blueprint: "amsterdam", mapArea: "drawn" }));
  assert.ok(s.mapArea && "polygon" in s.mapArea);
  applyWorldEdit(s, s, custom({ blueprint: "amsterdam", mapArea: "" }));
  assert.equal(s.mapArea, undefined);
});

test("a district of a real-map world keeps the city's map and looks; only the whole city takes a world", () => {
  const s = gridSociety(6);
  applyBlueprint(s, s, "amsterdam");
  const district = s.teams.find((team) => team.id !== s.rootGroupId);
  assert.ok(district);
  assert.match(districtWorldBlocked(s, district) ?? "", /whole city/);
  assert.throws(() => applyWorldEdit(s, district, custom({ blueprint: "florence" })), /whole city/);
  assert.equal(sceneLayout(s), "amsterdam");
  applyWorldEdit(s, district, custom({}));
  assert.equal(districtWorldBlocked(s, s), undefined);
  applyWorldEdit(s, s, custom({ blueprint: "florence" }));
  assert.equal(sceneLayout(s), "florence");
});

test("a real-map world draws a district saved with another city on the city's own map", () => {
  const s = gridSociety(6);
  applyBlueprint(s, s, "amsterdam");
  const district = s.teams.find((team) => team.id !== s.rootGroupId);
  assert.ok(district);
  applyBlueprint(s, district, "florence");
  assert.equal(resolvedLayout(s, district), "florence");
  const drawn = streetDrawnProject(s);
  assert.equal(resolvedLayout(drawn, district), "amsterdam");
  assert.equal(resolvedSkin(drawn, district), "amsterdam");
  assert.equal(resolvedLayout(s, district), "florence");
  const grid = gridSociety(6);
  assert.equal(streetDrawnProject(grid), grid);
});
