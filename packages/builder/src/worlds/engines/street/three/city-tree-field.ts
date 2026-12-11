// A real map's trees as an instanced field (shared/three/tree-field.ts), including unsurveyed streets:
// each tree planted once (city-tree-plan.ts) into square cells, its model by distance and its leaves' stage on a day
// (city-tree-models.ts), and its 28 instance floats: place and height, turn, leaf colour, the tree flag, width, trunk
// stretch and fork, lean, and its palette (bark, mottle, blossom, twigs).
import type { CityMap } from "../layout/city-map-data.ts";
import { leafState, plantTrees, type LeafStage, type PlantedTree } from "../layout/city-tree-plan.ts";
import { TREE_FORMS } from "../layout/city-tree-species.ts";
import { TREE_FAR, TREE_MID, trafficInstanceFloats, treeAssetVersion, type TreeCell, type TreeSource } from "../../../shared/three/index.ts";
import { treeModel, type TreeLod } from "./city-tree-models.ts";

export const TREE_CELL = 32;
// The tree flag of an instance (shader-chunks.ts treePointShader).
const TREE_ROOM = 8;
const STAGES: readonly LeafStage[] = ["bare", "sparse", "full"];
const LODS: readonly TreeLod[] = ["near", "mid", "far"];

const rgbOf = (hex: string): [number, number, number] =>
  [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
const packed = ([r, g, b]: readonly number[]): number =>
  Math.round(Math.max(0, Math.min(1, r!)) * 255) * 65536 + Math.round(Math.max(0, Math.min(1, g!)) * 255) * 256 + Math.round(Math.max(0, Math.min(1, b!)) * 255);
const TWIG = rgbOf("#5e544c");

/** The tree's 28 instance floats on a day, written at `at`; its leaf stage returned. */
export function treeInstance(tree: PlantedTree, day: number, out: Float32Array, at: number): LeafStage {
  const form = TREE_FORMS[tree.kind], state = leafState(tree, day);
  const blossom = state.blossom && form.leaves.blossom ? rgbOf(form.leaves.blossom) : null, share = ["blossom", "cherry", "lapacho", "jacaranda"].includes(tree.kind) ? .77 : .13;
  const leaf = blossom ? state.leaf.map((c, i) => c + (blossom[i]! - c) * share) : state.leaf;
  out.set([tree.x, tree.y, tree.z, tree.height, tree.turn[0], tree.turn[1], 0, leaf[0]!, leaf[1]!, leaf[2]!, TREE_ROOM,
    tree.width / form.width, tree.trunk / form.trunk, form.trunk, tree.lean[0], tree.lean[1],
    packed(rgbOf(form.bark[0]).map((c, i) => c * tree.tint[i]! * .96)), packed(rgbOf(form.bark[1])), packed(blossom ?? leaf),
    packed(TWIG.map((c, i) => c * (.9 + .1 * tree.tint[i]!))), packed(leaf), 0, 0, 0, tree.density, 0, 0, 0], at);
  return state.stage;
}

/** The map's trees as a field, or null for an empty page. */
export function cityTreeField(map: CityMap): TreeSource | null {
  if (!map.trees.length) return null;
  const planted = plantTrees(map), count = planted.length;
  const cells: TreeCell[] = [], byCell = new Map<string, number[]>();
  planted.forEach((tree, i) => {
    const key = Math.floor(tree.x / TREE_CELL) + "," + Math.floor(tree.z / TREE_CELL), list = byCell.get(key);
    if (list) list.push(i);
    else byCell.set(key, [i]);
  });
  for (const trees of byCell.values()) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, floor = Infinity, ceiling = -Infinity;
    for (const i of trees) {
      const t = planted[i]!, reach = t.height * (t.width * .6 + .012 + Math.hypot(t.lean[0], t.lean[1]));
      x0 = Math.min(x0, t.x - reach); x1 = Math.max(x1, t.x + reach); z0 = Math.min(z0, t.z - reach); z1 = Math.max(z1, t.z + reach);
      floor = Math.min(floor, t.y); ceiling = Math.max(ceiling, t.y + t.height);
    }
    cells.push({ box: [x0, x1, z0, z1], floor, ceiling, trees });
  }
  let day = NaN, stages: Uint8Array, instances: Float32Array;
  const settle = (on: number): void => {
    if (on === day) return;
    day = on;
    stages = new Uint8Array(count);
    instances = new Float32Array(count * trafficInstanceFloats);
    planted.forEach((tree, i) => { stages[i] = STAGES.indexOf(treeInstance(tree, on, instances, i * trafficInstanceFloats)); });
  };
  return {
    cells, count, revision: treeAssetVersion, stride: trafficInstanceFloats,
    model(tree, lod, on) {
      settle(on);
      const t = planted[tree]!;
      return treeModel(t.kind, STAGES[stages[tree]!]!, LODS[lod === TREE_MID ? 1 : lod === TREE_FAR ? 2 : 0]!, t.variant);
    },
    instances(on) {
      settle(on);
      return instances;
    },
  };
}

// Keep the working map first so its cutaways and followed agents retain their
// tree indices. Reuse each page's plantings and batch across page boundaries.
export function joinTreeFields(fields: readonly (TreeSource | null | undefined)[]): TreeSource | null {
  const sources = fields.filter((s): s is TreeSource => !!s);
  if (sources.length < 2) return sources[0] ?? null;
  const cells: TreeCell[] = [], offsets: number[] = [];
  const count = sources.reduce((sum, s) => sum + s.count, 0), owner = new Uint16Array(count);
  let base = 0;
  sources.forEach((s, i) => {
    offsets.push(base);
    owner.fill(i, base, base + s.count);
    for (const cell of s.cells) cells.push(base ? { ...cell, trees: cell.trees.map(t => t + base) } : cell);
    base += s.count;
  });
  let day = NaN, data: Float32Array;
  return {
    cells, count, stride: trafficInstanceFloats, revision: treeAssetVersion,
    model(tree, lod, on) {
      const index = owner[tree]!;
      return sources[index]!.model(tree - offsets[index]!, lod, on);
    },
    instances(on) {
      if (day !== on) {
        day = on;
        data = new Float32Array(count * trafficInstanceFloats);
        sources.forEach((s, i) => data.set(s.instances(on), offsets[i]! * trafficInstanceFloats));
      }
      return data;
    },
  };
}
