import assert from "node:assert/strict";
import { test } from "vitest";
import { dressedArchitecture, setSkin } from "@noopolis/model";
import { canalWard } from "../../../../simulation/catalog/index.ts";
import { skins } from "../../../contract/index.ts";
import type { StreetDressing } from "./street-dressing.ts";
import { neighborhoodScene } from "./street-models.ts";
import { streetSceneModel } from "./street-paths-context.ts";

const letters: StreetDressing = { roofName() {}, parkName() {}, boardName() {} };

test("amsterdam skin resolves in the catalog and street scene registry", () => {
  const skin = skins.get("amsterdam");
  assert.ok(skin, "amsterdam skin is registered in the catalog");
  assert.equal(skin.engine, "street");
  assert.equal(skin.artSet, "amsterdam");
  assert.equal(skin.name, "Amsterdam");
  assert.ok(streetSceneModel("amsterdam"), "streetSceneModel resolves amsterdam");

  const project = canalWard(31);
  setSkin(project, project, "amsterdam");
  assert.equal(dressedArchitecture(project, skin.artSet), "amsterdam");
});

test("amsterdam skin paints gabled canal houses, houseboats, and red bike lanes without altering layout or default city", () => {
  const project = canalWard(31);
  const plain = neighborhoodScene(project, false, false, letters);
  const amsterdam = neighborhoodScene(project, false, false, { ...letters, architecture: "amsterdam" });

  // Layout bounds, building count, and building positions stay identical.
  assert.deepEqual(amsterdam.bounds, plain.bounds);
  assert.equal(amsterdam.buildings.size, plain.buildings.size);
  for (const [id, building] of plain.buildings) {
    const dressed = amsterdam.buildings.get(id);
    assert.ok(dressed, "building " + id + " exists");
    assert.equal(dressed.x, building.x);
    assert.equal(dressed.z, building.z);
  }
  assert.equal(amsterdam.streetPaths.walk.edges.length, plain.streetPaths.walk.edges.length);

  // Distinct Dutch brick tones, white window mullions, red bike lanes, and moored houseboats appear only in amsterdam.
  const amsterdamColors = new Set(amsterdam.mesh.faces.map((f) => f.paint.css));
  const plainColors = new Set(plain.mesh.faces.map((f) => f.paint.css));
  // #b45141 -> rgb(180,81,65) red clinker bike lane
  assert.ok(amsterdamColors.has("rgb(180,81,65)"), "amsterdam includes red clinker bike-lane accents");
  assert.equal(plainColors.has("rgb(180,81,65)"), false, "default city skin is untouched");
  // #f6f2e8 -> rgb(246,242,232) crisp white Dutch mullions and cornice trim
  assert.ok(amsterdamColors.has("rgb(246,242,232)"), "amsterdam includes white window trim and mullions");
  // #2b2a29 -> rgb(43,42,41) moored houseboat barge hulls
  assert.ok(amsterdamColors.has("rgb(43,42,41)"), "amsterdam includes moored houseboats along the canal");
  // #8a7568 -> rgb(138,117,104) warm Dutch clinker brick roads
  assert.ok(amsterdamColors.has("rgb(138,117,104)"), "amsterdam paints warm Dutch clinker brick roads");
  assert.equal(plainColors.has("rgb(138,117,104)"), false, "default city roads stay untouched");
  // #3b6e6b -> rgb(59,110,107) deep North Sea teal-green canal water
  assert.ok(amsterdamColors.has("rgb(59,110,107)"), "amsterdam paints deep moody canal water");
  // #f8e2ad -> rgb(248,226,173) warm Dutch lantern globe
  assert.ok(amsterdamColors.has("rgb(248,226,173)"), "amsterdam places dark-iron Dutch lantern globes");
  // Stepped and bell gables push house owners taller than default city cottages.
  const maxHomeY = (scene: typeof plain) =>
    Math.max(
      ...[...scene.buildings.values()]
        .filter((b) => b.kind === "house")
        .map((b) => scene.mesh.owners.get(b.id)?.max[1] ?? 0),
    );
  assert.ok(maxHomeY(amsterdam) > maxHomeY(plain), "amsterdam canal houses rise taller with stepped/bell gables");
});
