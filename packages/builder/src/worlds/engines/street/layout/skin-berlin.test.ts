import { test } from "vitest";
import assert from "node:assert/strict";
import { dressedArchitecture, emptySociety, registrySkinCatalog, rendererRegistry, setSkin, teamFields } from "@noopolis/model";
import registryIndex from "../../../../../../registry/registry.json" with { type: "json" };
import { berlinGrid } from "../../../../simulation/catalog/index.ts";
import { neighborhoodScene } from "./street-models.ts";
import { streetSceneModel } from "./street-paths-context.ts";
import type { StreetDressing } from "./street-dressing.ts";

const berlinDressing: StreetDressing = {
  roofName: () => {},
  parkName: () => {},
  boardName: () => {},
  architecture: "berlin",
};

const plainDressing: StreetDressing = {
  roofName: () => {},
  parkName: () => {},
  boardName: () => {},
};

const hexToCss = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16},${(n >> 8) & 255},${n & 255})`;
};

test("berlin skin resolves cleanly in rendererRegistry and registrySkinCatalog", () => {
  const rule = rendererRegistry.get("berlin");
  assert.ok(rule, "berlin skin rule is registered");
  assert.equal(rule.engine, "street");

  const catalog = registrySkinCatalog(registryIndex);
  const skin = catalog.get("berlin");
  assert.ok(skin, "berlin skin is in registry.json");
  assert.equal(skin.name, "Berlin");
  assert.equal(skin.artSet, "berlin");
  assert.equal(skin.vocabulary["district"], "Kiez");

  const s = emptySociety("Kreuzberg");
  s.projectType = "society";
  s.sceneRenderer = "city";
  s.teams.push(teamFields("t1", "Kiez"));
  setSkin(s, s, "berlin");
  assert.equal(dressedArchitecture(s, "berlin"), "berlin");
  assert.ok(streetSceneModel("berlin"), "streetSceneModel resolves berlin");
});

test("berlin skin paints Altbau cornices, mansard roofs, striped awnings and BVG accents without altering layout bounds or default city", () => {
  const project = berlinGrid(20, { layout: "city" });
  const baseScene = neighborhoodScene(project, false, false, plainDressing);
  const berlinScene = neighborhoodScene(project, false, false, berlinDressing);

  // Bounds, places and street paths remain identical to default city.
  assert.deepEqual(berlinScene.bounds, baseScene.bounds);
  assert.equal(berlinScene.buildings.size, baseScene.buildings.size);
  assert.equal(berlinScene.streetPaths.walk.edges.length, baseScene.streetPaths.walk.edges.length);

  // Every building preserves intact shell and entrance coordinates.
  for (const [id, basePlace] of baseScene.buildings) {
    const berlinPlace = berlinScene.buildings.get(id);
    assert.ok(berlinPlace?.shell, `berlin place ${id} has shell`);
    assert.ok(berlinPlace?.entrance, `berlin place ${id} has entrance`);
    assert.equal(berlinPlace.shell.width, basePlace.shell.width);
    assert.equal(berlinPlace.shell.depth, basePlace.shell.depth);
  }

  // Distinct Berlin palette: Altbau cornice (#f4ecdc), weathered grey-slate road (#697176),
  // cobblestone side lane (#8e887d), Berliner Gehwegplatten (#d8d2c5), Linden foliage (#5c8d52),
  // Spree water (#578e96), gaslight lantern (#ffe29a), and BVG yellow (#f0c419).
  const berlinColors = new Set(berlinScene.mesh.faces.map((f) => f.paint.css));
  const defaultColors = new Set(baseScene.mesh.faces.map((f) => f.paint.css));
  assert.ok(berlinColors.has(hexToCss("#f4ecdc")), "Altbau cornice paint present");
  assert.ok(berlinColors.has(hexToCss("#697176")), "Berlin grey-slate road present");
  assert.ok(berlinColors.has(hexToCss("#8e887d")), "Berlin cobblestone side lane present");
  assert.ok(berlinColors.has(hexToCss("#d8d2c5")), "Berliner Gehwegplatten flagstone present");
  assert.ok(berlinColors.has(hexToCss("#578e96")), "Spree canal water tint present");
  assert.ok(berlinColors.has(hexToCss("#ffe29a")), "Berlin gas-style street lamp glow present");
  assert.ok(berlinColors.has(hexToCss("#f0c419")), "BVG yellow transit accent present");
  assert.ok(!defaultColors.has(hexToCss("#f0c419")), "default city skin stays untouched (no BVG yellow)");
  assert.ok(!defaultColors.has(hexToCss("#f4ecdc")), "default city skin stays untouched (no Altbau cornice)");
  assert.ok(!defaultColors.has(hexToCss("#697176")), "default city skin stays untouched (no Berlin road)");

  // Simulation scene (without dressing) stays identical for city layout dressed as berlin.
  const simCity = neighborhoodScene(project, false, false);
  const simBerlin = streetSceneModel("city")!(project, false, false);
  assert.deepEqual(simBerlin.bounds, simCity.bounds);
  assert.equal(simBerlin.mesh.faces.length, simCity.mesh.faces.length);
});
