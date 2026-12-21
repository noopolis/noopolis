// Proves Pompeii garden trees reuse the instanced tree-field GLB/card renderer with period Campanian species,
// zero double foliage (no map.trees overlap and no duplicate solid tree crowns), archaeological planting
// preservation, cheap distant cards, and bounded close-up geometry cost on pilot gardens.
import { benchmarkTimer } from "../../../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { loadTreeAsset, TREE_CARD, TREE_FAR, TREE_NEAR } from "../../../shared/three/index.ts";
import { SLAB_TOP } from "../layout/ancient-garden-draw.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GOLDEN_CUPIDS } from "../layout/pompeii-garden-houses.ts";
import { pompeiiGardens } from "../layout/pompeii-garden-kit.ts";
import { pompeiiHouseMesh } from "../layout/pompeii-house-kit.ts";
import { pompeiiHouse } from "../layout/pompeii-house-plan.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { cityTreeField } from "./city-tree-field.ts";
import {
  collectPompeiiGardenTrees, POMPEII_GARDEN_TREE_MODELS, pompeiiGardenSkipMapTrees, pompeiiGardenTreeField,
} from "./pompeii-garden-trees.ts";

const map = cityMap("pompeii");
const houseById = (id: string) => {
  const b = map.buildings.find((lot) => pompeiiHouse(lot)?.id === id);
  assert.ok(b, `missing building for ${id}`);
  return pompeiiHouse(b)!;
};

test("Pompeii garden trees use tree-field GLBs up close and cheap TREE_CARD from afar", { timeout: 30000 }, async () => {
  const entries = collectPompeiiGardenTrees(map);
  assert.ok(entries.length >= 600, `expected citywide Pompeii garden trees, got ${entries.length}`);

  const allowedModels = new Set(["olive", "cypress", "ficus", "blossom"]);
  const allowedSpecies = new Set(["olive", "cypress", "fig", "laurel", "pomegranate"]);
  for (const e of entries) {
    assert.ok(allowedSpecies.has(e.species), `unexpected garden tree species ${e.species}`);
    assert.ok(allowedModels.has(e.modelKind), `unexpected GLB model ${e.modelKind} for ${e.species}`);
  }
  assert.deepEqual(new Set(Object.values(POMPEII_GARDEN_TREE_MODELS).map((m) => m.kind)), allowedModels);

  for (const kind of allowedModels) await loadTreeAsset(kind);

  const timer = benchmarkTimer();
  const field = pompeiiGardenTreeField(map)!;
  const buildMs = timer?.();
  assert.ok(field, "pompeiiGardenTreeField returned a TreeSource");
  assert.equal(field.count, entries.length);
  if (buildMs !== undefined) assert.ok(buildMs < 5000, `tree field build took ${Math.round(buildMs)}ms`);

  // Every species uses a real multi-triangle branching GLB near and the 2-triangle TREE_CARD far.
  for (const sp of allowedSpecies) {
    const idx = entries.findIndex((e) => e.species === sp);
    assert.ok(idx >= 0, `expected at least one ${sp}`);
    const near = field.model(idx, TREE_NEAR, 106);
    const far = field.model(idx, TREE_FAR, 106);
    assert.equal(far, TREE_CARD, `${sp} far model is cheap TREE_CARD`);
    assert.ok(near !== TREE_CARD && near.length > TREE_CARD.length * 20, `${sp} near model is detailed branching GLB (${near.length} floats)`);
  }

  // Archaeological planting preserved: Polybius attested NW fig, Fugitives olive, Quartio orchard trees.
  assert.ok(entries.some((e) => e.plantId === "polybius-fig-nw" && e.species === "fig"), "Polybius attested NW fig in tree-field");
  assert.ok(entries.some((e) => e.gardenId === "r1-i21-p2/12" && e.species === "olive"), "Fugitives vineyard olive in tree-field");
  assert.ok(entries.filter((e) => e.gardenId === "r2-i2-p2/l").length >= 40, "Quartio orchard trees in tree-field");
});

test("zero double foliage: overlapping map.trees are skipped and solid garden mesh emits no duplicate tree crowns", () => {
  const skipped = pompeiiGardenSkipMapTrees(map);
  assert.ok(skipped.size >= 7, `expected House of the Faun overlapping map.trees to be skipped, got ${skipped.size}`);
  const street = cityTreeField(map, skipped)!;
  const drawnStreetIds = new Set(street.cells.flatMap((c) => c.trees));
  for (const idx of skipped) assert.ok(!drawnStreetIds.has(idx), `map.tree ${idx} must not draw inside a planned Pompeii garden`);

  // cityBackdrop wires the combined street + garden tree-field into backdrop.trees().
  const backdrop = cityBackdrop(map, new Set());
  assert.ok(backdrop.trees, "Pompeii backdrop exposes trees()");
  const combined = backdrop.trees()!;
  assert.equal(combined.count, map.trees.length + collectPompeiiGardenTrees(map).length);

  // Octavius Quartio orchard (trees + low crops, no shrubs/vines): plants owner has soil rings + low crops, NO tree crowns above 0.5m.
  const quartio = houseById("r2-i2-p2");
  const quartioPlants = pompeiiHouseMesh(quartio, true).owners.get("r2-i2-p2/l/garden/plants")!;
  assert.ok(quartioPlants.faces.length > 0);
  const maxY = Math.max(...quartioPlants.faces.flatMap((f) => f.points.map((p) => p[1]!)));
  assert.ok(maxY < SLAB_TOP + 0.65, `Quartio solid plants must not draw duplicate tree crowns (maxY=${maxY.toFixed(2)}m)`);
});

test("pilot gardens (Golden Cupids, Fugitives, Quartio) use detailed close flora with bounded vertex cost and zero far cost", () => {
  const budgets: readonly [string, string, number, number][] = [
    [GOLDEN_CUPIDS, "f", 300, 12000],
    ["r1-i21-p2", "12", 1500, 35000],
    ["r2-i2-p2", "l", 200, 12000],
  ];
  for (const [id, roomId, minFaces, maxFaces] of budgets) {
    const plan = houseById(id);
    const garden = pompeiiGardens(plan).find((g) => g.id === `${id}/${roomId}`)!;
    assert.ok(garden, `${id}/${roomId} garden exists`);
    const near = pompeiiHouseMesh(plan, true);
    const far = pompeiiHouseMesh(plan, false);
    const plants = near.owners.get(`${id}/${roomId}/garden/plants`)!;
    const beds = near.owners.get(`${id}/${roomId}/garden/beds`)!;
    assert.ok(plants.faces.length >= minFaces && plants.faces.length <= maxFaces,
      `${id}/${roomId} detailed plant face count ${plants.faces.length} within [${minFaces}, ${maxFaces}]`);
    assert.ok(beds.faces.length > garden.beds.length * 4, `${id}/${roomId} beds include bevelled edging or furrows`);
    assert.ok(![...far.owners.keys()].some((k) => k.includes("/garden/")), `${id}/${roomId} far shell has zero garden cost`);
  }
});
