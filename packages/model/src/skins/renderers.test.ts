import { test } from "vitest";
import assert from "node:assert/strict";
import { emptySociety, teamFields } from "../project/model.ts";
import type { Society, Team } from "../project/schema.ts";
import { sceneKind } from "../project/scene-kind.ts";
import { detectSkin, rendererRegistry } from "./renderers.ts";

const project = (type: string | undefined, root?: Team, ...teams: Team[]): Society => {
  const s = emptySociety("Old file");
  if (type) s.projectType = type;
  if (root) {
    s.teams.push(root);
    s.rootGroupId = root.id;
  }
  s.teams.push(...teams);
  return s;
};

test("files saved without a skin keep today's detection, in its order", () => {
  const mind = { ...teamFields("self", "Self"), groupType: "Mind" };
  const delegation = { ...teamFields("france", "France"), summitRole: "delegation" };
  const office = { ...teamFields("desk", "Desk"), groupType: "Organization" };
  const home = { ...teamFields("home", "Home"), groupType: "Household" };
  assert.equal(sceneKind(project("team", mind)), "mind");
  assert.equal(sceneKind(project(undefined, undefined, delegation, home)), "summit");
  assert.equal(sceneKind(project("society")), "city");
  assert.equal(sceneKind(project("team", home)), "city");
  assert.equal(sceneKind(project("organization", office)), "building");
  assert.equal(sceneKind(project("team", teamFields("crew", "Crew"))), "hierarchy");
  assert.equal(detectSkin(project("team", teamFields("crew", "Crew")), undefined), undefined);
});

test("an explicit skin on the project or its root wins over detection", () => {
  const home = { ...teamFields("home", "Home"), groupType: "Household" };
  const s = project("team", home);
  s.sceneRenderer = "building";
  assert.equal(sceneKind(s), "building");
  delete s.sceneRenderer;
  home.sceneRenderer = "metropolis";
  assert.equal(sceneKind(s), "metropolis");
  home.sceneRenderer = "atlantis";
  assert.equal(sceneKind(s), "city", "an unknown name falls back to detection");
  assert.equal(rendererRegistry.resolve(null).id, "hierarchy");
});
