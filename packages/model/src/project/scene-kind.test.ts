import { test } from "vitest";
import assert from "node:assert/strict";
import { teamFields } from "./model.ts";
import {
  applyBlueprint, dressedArchitecture, focusSkin, layoutFamily, resolvedArtSet, resolvedLayout, resolvedSkin, sceneArchitecture, sceneBranch,
  sceneLayout, setDistrictOverride, setLayout, setSkin,
} from "./scene-kind.ts";
import type { Society } from "./schema.ts";

const world = (sceneRenderer?: string): Society =>
  ({ id: "w", name: "W", description: "", teams: [], people: [], relations: [], projectType: "society", ...(sceneRenderer && { sceneRenderer }) });

test("setSkin changes only the skin: the layout is never pinned or changed", () => {
  const s = world("city");
  setLayout(s, s, "amsterdam");
  for (const skin of ["rome", "berlin", "tokyo", "city", "amsterdam"]) {
    setSkin(s, s, skin);
    assert.equal(s.sceneRenderer, skin);
    assert.equal(s.worldLayout, "amsterdam");
    assert.equal(sceneLayout(s), "amsterdam");
  }
  const fresh = world("city");
  setSkin(fresh, fresh, "amsterdam");
  assert.equal(fresh.worldLayout, undefined, "a skin never pins a layout");
  assert.equal(sceneLayout(fresh), "city", "an Amsterdam skin alone keeps the City layout");
  setSkin(fresh, fresh, "building");
  assert.equal(sceneLayout(fresh), "building", "another engine draws its own layout");
  setSkin(fresh, fresh, "city");
  assert.equal(sceneLayout(fresh), "city");
});

test("setLayout changes only the layout, from the layout registry, never the skin registry", () => {
  const s = world("tokyo");
  setLayout(s, s, "amsterdam");
  assert.equal(s.sceneRenderer, "tokyo", "Tokyo looks on the Amsterdam layout");
  assert.equal(sceneLayout(s), "amsterdam");
  assert.throws(() => setLayout(s, s, "atlantis"), /layout/);
  assert.equal(s.worldLayout, "amsterdam");
  setLayout(s, s, "graph");
  assert.equal(s.sceneRenderer, "hierarchy", "only a layout its engine cannot draw changes the skin");
  setLayout(s, s, null);
  assert.equal(s.worldLayout, undefined);
});

test("City skin on the Amsterdam layout draws modern art: a layout never forces its looks", () => {
  const s = world("city");
  setLayout(s, s, "amsterdam");
  assert.equal(resolvedArtSet(s), "modern");
  assert.equal(dressedArchitecture(s, resolvedArtSet(s)), "modern", "the street engine paints the skin's art set");
  assert.equal(layoutFamily(s), "amsterdam", "the layout family is how it is laid out, not how it looks");
  setSkin(s, s, "amsterdam");
  assert.equal(resolvedArtSet(s), "amsterdam");
  setSkin(s, s, "rome");
  assert.equal(layoutFamily(s), "amsterdam", "a skin never changes the layout family");
  setLayout(s, s, "metropolis");
  assert.equal(resolvedArtSet(s), "roman");
  assert.equal(sceneArchitecture(s), "modern");
  assert.equal(dressedArchitecture(s, "orbit"), undefined, "an art set that is no street art set draws as the engine does");
});

test("a blueprint sets layout and skin in one edit and keeps everything else", () => {
  const s = world("city");
  const district = { ...teamFields("jordaan-6", "Jordaan 6"), mapSymbol: "district", behavior: "behavior/modern-city" };
  s.teams.push(district, { ...teamFields("home-6", "Home 6", district.id), groupType: "Household" });
  applyBlueprint(s, district, "rome");
  assert.deepEqual([district.worldLayout, district.sceneRenderer, district.blueprint, district.behavior],
    ["rome", "rome", "rome", "behavior/modern-city"], "a behavior of its own is kept");
  assert.equal(resolvedLayout(s, district), "rome");
  assert.equal(resolvedSkin(s, s.teams[1]), "rome");
  setSkin(s, district, "city");
  assert.equal(district.blueprint, undefined, "a changed axis no longer carries the preset's name");
  assert.equal(district.worldLayout, "rome");
  applyBlueprint(s, s, "rome");
  assert.equal(s.behavior, "behavior/historical-rome", "the preset's behavior fills an empty one");
  assert.throws(() => applyBlueprint(s, s, "atlantis"), /preset/);
});

test("district records override the axes of the group they name, and clearing one clears it", () => {
  const s = world("city");
  const district = { ...teamFields("north", "North"), mapSymbol: "district" };
  s.teams.push(district);
  setDistrictOverride(s, "north", "layout", "amsterdam");
  setDistrictOverride(s, "north", "skin", "berlin");
  assert.equal(resolvedLayout(s, district), "amsterdam");
  assert.equal(resolvedArtSet(s, district), "berlin");
  assert.equal(focusSkin(s, "north"), "berlin");
  assert.equal(sceneBranch(s, "north").worldLayout, "amsterdam");
  setDistrictOverride(s, "north", "layout", "");
  setDistrictOverride(s, "north", "skin", undefined);
  assert.deepEqual(s.districts, [{ id: "north" }]);
  assert.equal(resolvedLayout(s, district), "city");
  assert.throws(() => setDistrictOverride(s, "north", "layout", "atlantis"), /layout/);
});

test("a settlement laid out as a Metropolis inside Rome keeps Rome's looks", () => {
  const s = world("rome");
  s.worldLayout = "rome";
  const rome = { ...teamFields("subura", "Subura"), sceneRenderer: "rome", worldLayout: "metropolis" };
  s.teams.push(rome);
  assert.equal(focusSkin(s, "subura"), "rome", "Rome embeds a Metropolis layout");
  const branch = sceneBranch(s, "subura");
  assert.deepEqual([branch.sceneRenderer, sceneLayout(branch), resolvedArtSet(branch), layoutFamily(branch)],
    ["rome", "metropolis", "roman", "roman"], "a district in Rome is laid out and runs as Roman");
});
