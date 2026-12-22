// Private backyard trees (from yards.json) as an instanced TreeSource reusing the shared branching GLBs,
// distant crown cards and seasonal leaf calendar (city-tree-field.ts + tree-material.ts).
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { seeded, treeId, TREE_VARIANTS, type LeafStage, type PlantedTree } from "../layout/city-tree-plan.ts";
import { TREE_FORMS } from "../layout/city-tree-species.ts";
import { TREE_FAR, trafficInstanceFloats, type TreeCell, type TreeSource } from "../../../shared/three/index.ts";
import { TREE_CELL, treeInstance } from "./city-tree-field.ts";
import { treeModel } from "./city-tree-models.ts";

const STAGES: readonly LeafStage[] = ["bare", "sparse", "full"];
const BROADLEAF_FALLBACK = ["linden", "maple", "elm", "oak"] as const;
const between = (r: () => number, lo: number, hi: number): number => lo + (hi - lo) * r();

function plantYardTrees(map: CityMap): PlantedTree[] {
  const yards = map.yards;
  if (!yards || !yards.trees.length) return [];
  const south = map.city === "buenos-aires" || map.city === "buenos-aires-almagro";
  return yards.trees.map((entry) => {
    const [x, z] = entry.at;
    const id = treeId(x, z);
    const r = seeded(id ^ 0x517cc1b7);
    // Broad courtyard crowns tagged conifer (winter turf/ivy underneath) or bright waterside willows remap to natural courtyard broadleaves.
    const kind = (entry.kind === "conifer" && entry.widthRatio > 0.65) || entry.kind === "willow"
      ? BROADLEAF_FALLBACK[id % BROADLEAF_FALLBACK.length]!
      : entry.kind;
    const form = TREE_FORMS[kind];
    const metres = Math.max(2.2, entry.heightM) * between(r, 0.94, 1.06);
    const turn = r() * Math.PI * 2;
    const tilt = Math.pow(r(), 2) * 0.045;
    const towards = r() * Math.PI * 2;
    const widthBase = entry.widthRatio > 0 ? Math.max(0.55, Math.min(1.85, entry.widthRatio)) : form.width;
    const groundH = map.hasTerrain ? map.groundOffset(x, z) : 0;
    return {
      id,
      kind,
      variant: Math.floor(r() * TREE_VARIANTS),
      x,
      y: GROUND_Y + groundH,
      z,
      height: metres / CITY_UNIT,
      width: widthBase * between(r, 0.9, 1.1),
      trunk: form.trunk * between(r, 0.8, 1.12),
      turn: [Math.cos(turn), Math.sin(turn)],
      lean: [Math.cos(towards) * tilt, Math.sin(towards) * tilt],
      // Natural muted leaf-green tones matched to Amsterdam 2025 summer aerial crowns (no neon lumps).
      tint: [between(r, 1, 1.14), between(r, 0.94, 1.06), between(r, 1.08, 1.22)],
      phase: Math.round(between(r, -8, 8)),
      tone: Math.floor(r() * form.leaves.summer.length),
      density: between(r, 0.94, 1.18),
      south,
    };
  });
}

/** Instanced TreeSource for a city's private backyard trees, or null when none are baked. */
export function cityYardTreeField(map: CityMap): TreeSource | null {
  const planted = plantYardTrees(map);
  if (!planted.length) return null;
  const count = planted.length;
  const cells: TreeCell[] = [];
  const byCell = new Map<string, number[]>();
  planted.forEach((tree, i) => {
    const key = Math.floor(tree.x / TREE_CELL) + "," + Math.floor(tree.z / TREE_CELL);
    const list = byCell.get(key);
    if (list) list.push(i);
    else byCell.set(key, [i]);
  });
  for (const trees of byCell.values()) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, floor = Infinity, ceiling = -Infinity;
    for (const i of trees) {
      const t = planted[i]!;
      const reach = t.height * (t.width * 0.6 + 0.015 + Math.hypot(t.lean[0], t.lean[1]));
      x0 = Math.min(x0, t.x - reach);
      x1 = Math.max(x1, t.x + reach);
      z0 = Math.min(z0, t.z - reach);
      z1 = Math.max(z1, t.z + reach);
      floor = Math.min(floor, t.y);
      ceiling = Math.max(ceiling, t.y + t.height);
    }
    cells.push({ box: [x0, x1, z0, z1], floor, ceiling, trees });
  }
  let day = NaN;
  let stages: Uint8Array;
  let instances: Float32Array;
  const settle = (on: number): void => {
    if (on === day) return;
    day = on;
    stages = new Uint8Array(count);
    instances = new Float32Array(count * trafficInstanceFloats);
    planted.forEach((tree, i) => {
      stages[i] = STAGES.indexOf(treeInstance(tree, on, instances, i * trafficInstanceFloats));
    });
  };
  return {
    cells,
    count,
    stride: trafficInstanceFloats,
    model(tree, lod, on) {
      settle(on);
      const t = planted[tree]!;
      return treeModel(t.kind, STAGES[stages[tree]!]!, lod === TREE_FAR ? "far" : "near", t.variant);
    },
    instances(on) {
      settle(on);
      return instances;
    },
  };
}
