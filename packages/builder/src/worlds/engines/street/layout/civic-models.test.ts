import { test } from "vitest";
import assert from "node:assert/strict";
import { civicPlaceKindIds, placeModels } from "@noopolis/model";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { skins } from "../../../contract/skins.ts";
import { civicBuilders } from "./civic-models.ts";

const streetSkins = skins.all.filter((skin) => skin.engine === "street");

test("every civic place kind has a name and a model in every street skin", () => {
  assert.ok(streetSkins.length >= 3, "city, metropolis and Rome are street skins");
  for (const skin of streetSkins)
    for (const kind of civicPlaceKindIds) {
      const dressed = skin.places[kind];
      assert.ok(dressed?.name && dressed.model, skin.id + " dresses " + kind);
    }
});

test("each street skin gives every civic kind a distinct model, real-city skins inherit city's set, and architectural families share no model", () => {
  const byId = new Map(streetSkins.map((skin) => [skin.id, skin]));
  const modelsOf = (skin: (typeof streetSkins)[number]) => civicPlaceKindIds.map((kind) => skin.places[kind]?.model);
  for (const skin of streetSkins)
    assert.equal(new Set(modelsOf(skin)).size, civicPlaceKindIds.length, skin.id + " gives every kind its own model");
  const families = ["city", "metropolis", "rome", "athens"].map((id) => {
    const skin = byId.get(id);
    assert.ok(skin, id + " skin exists");
    return skin;
  });
  // Real-city skins inherit a family's generic civic models for grid worlds: Rome's for a Roman skin, else City's, or
  // Metropolis's towers for a modern one (New York, which took the Dense Metropolis Grid's place).
  for (const skin of streetSkins) {
    if (!families.includes(skin)) {
      const allowed = families.filter((f) => f.artSet === skin.artSet || (skin.artSet !== "roman" && f.id === "city"));
      assert.ok(allowed.some((f) => modelsOf(f).every((model, i) => model === modelsOf(skin)[i])), skin.id + " inherits its family civic models");
    }
  }
  for (const skin of families) {
    const models = modelsOf(skin);
    for (const other of families)
      if (other !== skin) assert.ok(models.every((model) => !modelsOf(other).includes(model)),
        skin.id + " and " + other.id + " share no model");
  }
});

test("every place model builds a solid on a city lot and on a metropolis lot", () => {
  for (const model of placeModels)
    for (const lot of [{ width: 6.6, depth: 4.6, floors: 1 }, { width: 10.6, depth: 8.7, floors: 3 }]) {
      const m = citySolids();
      m.tag("place");
      const built = civicBuilders[model](m, { x: 0, z: 0, front: 1, y: .3, seed: 3, ...lot });
      const owner = m.owners.get("place");
      assert.ok(owner && owner.faces.length > 20, model + " draws a building");
      assert.ok(built.top > .3 && built.anchor[1] >= built.top - .01, model + " reports its roof and anchor");
      // A model stays on its lot so it never covers the street or its neighbours.
      assert.ok((owner.min[0] ?? 0) >= -lot.width / 2 - 1.2 && (owner.max[0] ?? 0) <= lot.width / 2 + 1.2, model + " fits its lot's width");
      assert.ok((owner.min[2] ?? 0) >= -lot.depth / 2 - 1.6 && (owner.max[2] ?? 0) <= lot.depth / 2 + 1.6, model + " fits its lot's depth");
    }
});
