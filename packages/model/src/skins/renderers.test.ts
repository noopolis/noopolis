import { test } from "vitest";
import assert from "node:assert/strict";
import { emptySociety, teamFields } from "../project/model.ts";
import type { Society, Team } from "../project/schema.ts";
import { sceneKind } from "../project/scene-kind.ts";
import { defaultSkin, rendererRegistry } from "./renderers.ts";

const project = (type: string | undefined, root?: Team, ...teams: Team[]): Society => {
  const s = emptySociety("Unnamed skin");
  if (type) s.projectType = type;
  if (root) {
    s.teams.push(root);
    s.rootGroupId = root.id;
  }
  s.teams.push(...teams);
  return s;
};

test("a project that names no skin is drawn by its declared type, never guessed from its contents", () => {
  const mind = { ...teamFields("self", "Self"), groupType: "Mind" };
  const delegation = { ...teamFields("france", "France"), summitRole: "delegation" };
  const home = { ...teamFields("home", "Home"), groupType: "Household" };
  assert.equal(sceneKind(project(undefined, undefined, delegation, home)), "hierarchy", "no declared type: the fallback");
  assert.equal(sceneKind(project("society")), "city");
  assert.equal(sceneKind(project("organization", { ...teamFields("desk", "Desk"), groupType: "Organization" })), "building");
  assert.equal(sceneKind(project("team", mind)), "hierarchy", "a mind names its skin; nothing reads the group type");
  assert.equal(defaultSkin(project("team", home)), "hierarchy");
});

test("an explicit skin on the project or its root wins over the type default", () => {
  const home = { ...teamFields("home", "Home"), groupType: "Household" };
  const s = project("team", home);
  s.sceneRenderer = "city";
  assert.equal(sceneKind(s), "city");
  delete s.sceneRenderer;
  home.sceneRenderer = "metropolis";
  assert.equal(sceneKind(s), "metropolis");
  home.sceneRenderer = "atlantis";
  assert.equal(sceneKind(s), "hierarchy", "an unknown name falls back to the type default");
  assert.equal(rendererRegistry.resolve(null).id, "hierarchy");
});

test("each skin rule carries its art set, the only look axis", () => {
  const art = Object.fromEntries(rendererRegistry.all.map((skin) => [skin.id, skin.artSet]));
  assert.equal(art["city"], "modern");
  assert.equal(art["amsterdam"], "amsterdam");
  assert.equal(art["roman-empire"], "roman");
});
