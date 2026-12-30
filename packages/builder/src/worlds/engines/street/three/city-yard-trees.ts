// Private backyard trees (from yards.json) as an instanced TreeSource reusing the shared branching GLBs,
// distant crown cards and seasonal leaf calendar (city-tree-field.ts + tree-material.ts).
import type { CityMap } from "../layout/city-map-data.ts";
import { yardsOf } from "../layout/city-yards-detailed.ts";
import type { TrunkGrid } from "../layout/city-yards-walls.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { YardTree } from "../layout/city-map-yards.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { seeded, treeId, TREE_VARIANTS, type LeafStage, type PlantedTree } from "../layout/city-tree-plan.ts";
import { TREE_FORMS } from "../layout/city-tree-species.ts";
import { TREE_FAR, trafficInstanceFloats, type TreeCell, type TreeSource } from "../../../shared/three/index.ts";
import { TREE_CELL, treeInstance } from "./city-tree-field.ts";
import { treeModel } from "./city-tree-models.ts";
import { yardLook } from "./city-yards-late.ts";

const STAGES: readonly LeafStage[] = ["bare", "sparse", "full"];
const BROADLEAF_FALLBACK = ["elm", "maple", "linden", "plane"] as const;
const YARD_TREE_REPLACE_RADIUS = 2.2;
// The bake left out each yard tree within 3.5 m of a map tree, so nearer than this both are one tree, and farther two.
const SAME_TREE = 3.5 / CITY_UNIT;
const YARD_GRID_CELL = 4;
const between = (r: () => number, lo: number, hi: number): number => lo + (hi - lo) * r();

/** Map tree indices replaced by baked yard trees: inside a private yard, or directly under a new yard crown. The Detailed
 *  look keeps every tree of the map but those in a house or a shed. */
export function yardSkipMapTrees(map: CityMap): ReadonlySet<number> | undefined {
  const yards = yardsOf(map);
  if (!yards || !yards.trees.length || !map.trees.length) return undefined;
  const grid = new Map<string, number[]>();
  for (let i = 0; i < yards.trees.length; i++) {
    const [x, z] = yards.trees[i]!.at;
    const key = Math.floor(x / YARD_GRID_CELL) + "," + Math.floor(z / YARD_GRID_CELL);
    const list = grid.get(key);
    if (list) list.push(i);
    else grid.set(key, [i]);
  }
  const skip = new Set<number>(), keep = yardLook(map), baseR2 = YARD_TREE_REPLACE_RADIUS ** 2, r2 = (keep ? SAME_TREE : YARD_TREE_REPLACE_RADIUS) ** 2;
  const restored: number[] = [];
  const trunks = keep ? new keep.TrunkGrid() : undefined;
  for (let i = 0; i < map.trees.length; i++) {
    const [x, z] = map.trees[i]!;
    const inYard = yards.inPrivateYard(x, z);
    if (!keep && inYard) {
      skip.add(i);
      continue;
    }
    const gx = Math.floor(x / YARD_GRID_CELL), gz = Math.floor(z / YARD_GRID_CELL);
    let hit = false, hitBase = false;
    for (let dx = -1; dx <= 1 && !hit; dx++) {
      for (let dz = -1; dz <= 1 && !hit; dz++) {
        const list = grid.get((gx + dx) + "," + (gz + dz));
        if (!list) continue;
        for (const yi of list) {
          const [yx, yz] = yards.trees[yi]!.at;
          const ox = x - yx, oz = z - yz, d2 = ox * ox + oz * oz;
          if (d2 <= baseR2) hitBase = true;
          if (d2 <= r2) { hit = true; break; }
        }
      }
    }
    const broughtBack = inYard || hitBase;
    if (hit) skip.add(i);
    else if (keep && (!keep.clearOfWalls(map, x, z) || (broughtBack && !keep.clearOfObstacles(map, x, z)))) skip.add(i);
    else if (keep) {
      if (broughtBack) restored.push(i);
      else trunks!.add(x, z);
    }
  }
  // Restored map trees also stay clear of any other kept tree trunk.
  if (trunks) for (const i of restored) {
    const [x, z] = map.trees[i]!;
    if (trunks.near(x, z)) skip.add(i);
    else trunks.add(x, z);
  }
  return skip.size ? skip : undefined;
}

function plantYardTrees(map: CityMap, trees: readonly YardTree[], trunks?: TrunkGrid): PlantedTree[] {
  const south = map.city === "buenos-aires" || map.city === "buenos-aires-almagro";
  const look = yardLook(map);
  let occupied = trunks;
  if (look && !occupied) {
    occupied = new look.TrunkGrid();
    const skipped = yardSkipMapTrees(map);
    for (let i = 0; i < map.trees.length; i++) if (!skipped?.has(i)) occupied.add(map.trees[i]![0], map.trees[i]![1]);
  }
  return trees.flatMap((entry) => {
    let [x, z] = entry.at;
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
    const variant = Math.floor(r() * TREE_VARIANTS);
    let width = widthBase * between(r, 0.9, 1.1);
    if (look) {
      const place = look.clearOfRoofs(map, x, z, metres / CITY_UNIT, width, (px, pz) => occupied!.near(px, pz));
      if (!place) return [];
      [x, z, width] = place;
      occupied!.add(x, z);
    }
    const groundH = map.hasTerrain ? map.groundOffset(x, z) : 0;
    return [{
      id,
      kind,
      variant,
      x,
      y: GROUND_Y + groundH,
      z,
      height: metres / CITY_UNIT,
      width,
      trunk: form.trunk * between(r, 0.8, 1.12),
      turn: [Math.cos(turn), Math.sin(turn)],
      lean: [Math.cos(towards) * tilt, Math.sin(towards) * tilt],
      // Match Amsterdam street trees' natural leaf colour (sunlit ~rgb(95,135,55), shade ~rgb(45,70,30)) with small per-tree variation.
      tint: [between(r, 0.8, 0.96), between(r, 0.78, 0.92), between(r, 0.76, 0.9)],
      phase: Math.round(between(r, -8, 8)),
      tone: Math.floor(r() * form.leaves.summer.length),
      density: between(r, 0.84, 1.12),
      south,
    }];
  });
}

/** Instanced TreeSource for a city's private backyard trees, or for `trees` of them, or null when none are baked.
 *  They are culled in squares of `side` units. */
export function cityYardTreeField(map: CityMap, trees: readonly YardTree[] = yardsOf(map)?.trees ?? [], side = TREE_CELL, trunks?: TrunkGrid): TreeSource | null {
  const planted = plantYardTrees(map, trees, trunks);
  if (!planted.length) return null;
  const count = planted.length;
  const cells: TreeCell[] = [];
  const byCell = new Map<string, number[]>();
  planted.forEach((tree, i) => {
    const key = Math.floor(tree.x / side) + "," + Math.floor(tree.z / side);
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
