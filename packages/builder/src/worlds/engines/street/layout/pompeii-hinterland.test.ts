// Guard tests for Pompeii (AD 79) hinterland layout: instanced trees, gate necropolises,
// extra roads, and conjectural Sarno River port placement and labeling.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pointInRing } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { plantTree } from "./city-tree-plan.ts";
import {
  POMPEII_HINTERLAND_EXTRA_ROADS, POMPEII_HINTERLAND_NECROPOLES, POMPEII_INSTANCED_TREE_RADIUS,
  POMPEII_SARNO_PORT, collectPompeiiHinterlandTrees, horizonBiomeAt, isPompeiiHinterlandLand,
  sampleHorizonElevation,
} from "./pompeii-hinterland.ts";
import { POMPEII_GATE_SPECS } from "./pompeii-gates-data.ts";

test("conjectural Sarno River port sits outside walls on the north Sarno bank, connected to Porta di Stabia", () => {
  const map = cityMap("pompeii");
  const hz = map.horizon!;
  assert.equal(POMPEII_SARNO_PORT.status, "conjectural");
  assert.ok(POMPEII_SARNO_PORT.note.includes("debated"), "port note labels historical debate");
  assert.ok(POMPEII_SARNO_PORT.candidateSites.length >= 2, "lists multiple scholarly candidate sites");

  const [px, pz] = POMPEII_SARNO_PORT.centre;
  assert.equal(pointInRing([px, pz], map.outline), false, "port must never sit inside Pompeii city walls");
  const stabia = POMPEII_GATE_SPECS["Porta di Stabia"]!;
  const distM = Math.hypot(px - stabia.centre[0], pz - stabia.centre[1]) * CITY_UNIT;
  assert.ok(distM > 700 && distM < 1300, `port sits ~940 m south of Porta di Stabia (got ${distM.toFixed(0)} m)`);

  // Quay sits on dry alluvial land right beside the Sarno River channel.
  assert.equal(horizonBiomeAt(hz, px, pz), 0, "port quay sits on alluvial land");
  assert.equal(horizonBiomeAt(hz, px, pz + 30), 2, "river channel lies directly south of port quay");

  // Via Stabiana South (baked road 5) terminates at the port quay plaza.
  const viaStabiana = hz.features!.roads[5]!;
  const endX = viaStabiana[viaStabiana.length - 2]!, endZ = viaStabiana[viaStabiana.length - 1]!;
  assert.ok(Math.hypot(endX - px, endZ - pz) < 15, "Via Stabiana South connects directly to the Sarno port");

  // Coastal connector road links Via Marina landing to the Sarno port.
  assert.ok(POMPEII_HINTERLAND_EXTRA_ROADS.length >= 2, "includes coastal and riverside port connectors");
});

test("all 7 Pompeii gates have extra-mural necropolis corridors outside the city walls", () => {
  const map = cityMap("pompeii");
  const coveredGates = new Set(POMPEII_HINTERLAND_NECROPOLES.map((c) => c.gateName));
  for (const gateName of Object.keys(POMPEII_GATE_SPECS)) {
    assert.ok(coveredGates.has(gateName), `necropolis corridor covers ${gateName}`);
  }
  for (const corr of POMPEII_HINTERLAND_NECROPOLES) {
    assert.equal(pointInRing(corr.end, map.outline), false, `${corr.gateName} corridor extends outside walls`);
  }
});

test("hinterland instanced trees use Mediterranean species, stay outside walls and water, and seat on horizon terrain", () => {
  const map = cityMap("pompeii");
  const hz = map.horizon!;
  const extra = collectPompeiiHinterlandTrees(map);
  assert.ok(extra.length >= 150 && extra.length <= 800, `hinterland tree count bounded for cost (got ${extra.length})`);
  assert.equal(map.treeKinds?.length, map.trees.length, "treeKinds aligns with map.trees");
  assert.equal(map.treeHeights?.length, map.trees.length, "treeHeights aligns with map.trees");

  const counts = { olive: 0, cypress: 0, umbrella: 0 };
  for (const t of extra) {
    assert.equal(pointInRing(t.at, map.outline), false, "no hinterland tree inside city walls");
    assert.ok(isPompeiiHinterlandLand(map, t.at[0], t.at[1], 5), "tree stands on buildable land");
    const biome = horizonBiomeAt(hz, t.at[0], t.at[1]);
    assert.notEqual(biome, 1, "no tree in the Bay of Naples");
    assert.notEqual(biome, 2, "no tree in the Sarno River");
    assert.ok(Math.hypot(t.at[0], t.at[1]) <= POMPEII_INSTANCED_TREE_RADIUS + 40, "within instanced pipeline zone");
    if (t.kind === "olive" || t.kind === "cypress" || t.kind === "umbrella") counts[t.kind]++;
  }
  assert.ok(counts.olive >= 100, `substantial olive groves (${counts.olive})`);
  assert.ok(counts.cypress >= 50, `roadside cypresses (${counts.cypress})`);
  assert.ok(counts.umbrella >= 3, `coastal/port stone pines (${counts.umbrella})`);

  // Verify plantTree seats hinterland trees on the horizon elevation rather than clamping to city bounds.
  const baseCount = map.trees.length - extra.length;
  const sampleIdx = baseCount + Math.floor(extra.length / 2);
  const planted = plantTree(map, sampleIdx);
  const expectedH = sampleHorizonElevation(map, planted.x, planted.z);
  assert.ok(Math.abs((planted.y - GROUND_Y) - expectedH) < 0.05, "hinterland tree sits flush on horizon terrain");
});
