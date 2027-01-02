// A real map's trees as an instanced field (shared/three/tree-field.ts), including unsurveyed streets:
// each tree planted once (city-tree-plan.ts) into square cells, its model by distance and its leaves' stage on a day
// (city-tree-models.ts), and its 28 instance floats: place and height, turn, leaf colour, the tree flag, width, trunk
// stretch and fork, lean, and its palette (bark, mottle, blossom, twigs, the sheet and row of its far pictures).
import { finishSteps, renderLook, type WorkSteps } from "../../../core/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { pointInBox } from "../layout/city-map-clip.ts";
import { croppedMapInfo } from "../layout/city-map-crop.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { leafState, plantTree, treeColor, TREE_VARIANTS, type PlantedTree } from "../layout/city-tree-plan.ts";
import { TREE_FORMS, TREE_KINDS } from "../layout/city-tree-species.ts";
import { TREE_CLOSE, TREE_FAR, trafficInstanceFloats, type TreeCell, type TreeSource } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { TreeKind } from "../layout/city-tree-species.ts";
import { GROWN_KINDS, type GrownStage } from "./city-grown-trees.ts";
import { treeModel } from "./city-tree-models.ts";
import { birHakeimCrownWidth, insideParisBirHakeimCanopy } from "./station-place-paris.ts";

export const TREE_CELL = 32;
// The tree flag of an instance (shader-chunks.ts treePointShader).
const TREE_ROOM = 8;
export const STAGES: readonly GrownStage[] = ["bare", "sparse", "full", "young"];
// city-map-bake-tree-models.ts writes two views per variant followed by the species leaf mask.
const kinds = TREE_KINDS.filter(kind => kind !== "unknown");
const layers = TREE_VARIANTS * 2 + 1;
// Only these kinds have a leaf of their own in the atlas. The sprays of the others take the elm's.
const OWN_LEAF: ReadonlySet<string> = new Set(["elm", "plane", "linden", "maple", "blossom"]);

const packed = ([r, g, b]: readonly number[]): number =>
  Math.round(Math.max(0, Math.min(1, r!)) * 255) * 65536 + Math.round(Math.max(0, Math.min(1, g!)) * 255) * 256 + Math.round(Math.max(0, Math.min(1, b!)) * 255);
const TWIG = treeColor("#5e544c");

// The Detailed look's first leaves, as photos of April and May show them: a clear yellow green.
const FRESH_GREEN = "#94b545", FRESH: Partial<Record<TreeKind, string>> = { linden: "#9cbf4c", beech: "#a3c44c", chestnut: "#7fa53c", oak: "#a2b04a", birch: "#9cbb52" };
// Limes on a street are green before the middle of April.
const EARLY: Partial<Record<TreeKind, number>> = { linden: 12 };

/** The picture of a grown tree in the distance, counted from 1; 0: none. */
const farPicture = (kind: TreeKind, blossom: boolean): number => { const look = GROWN_KINDS[kind]; return look ? (blossom && look.farFlowers || look.far) + 1 : 0; };
/** Whether the instance of this tree wears a blossom colour of its own beside its leaves. */
export const inBlossom = (instances: Float32Array, tree: number): boolean => instances[tree * trafficInstanceFloats + 18] !== instances[tree * trafficInstanceFloats + 20];

/** The tree's 28 instance floats on a day, written at `at`; its leaf stage returned. */
export function treeInstance(tree: PlantedTree, day: number, out: Float32Array, at: number, fresh = renderLook() === "detailed"): GrownStage {
  const form = TREE_FORMS[tree.kind], state = leafState(tree, day, fresh ? { fresh: FRESH[tree.kind] ?? FRESH_GREEN, early: EARLY[tree.kind] ?? 0 } : undefined);
  const blossom = state.blossom && form.leaves.blossom ? treeColor(form.leaves.blossom) : null, share = ["blossom", "cherry", "lapacho", "jacaranda"].includes(tree.kind) ? .77 : .13;
  const leaf = blossom ? state.leaf.map((c, i) => c + (blossom[i]! - c) * share) : state.leaf;
  const base = kinds.indexOf(tree.kind) * layers, leafColor = packed(leaf);
  out.set([tree.x, tree.y, tree.z, tree.height, tree.turn[0], tree.turn[1], tree.width, leaf[0]!, leaf[1]!, leaf[2]!, TREE_ROOM,
    tree.width / form.width, tree.trunk / form.trunk, form.trunk, tree.lean[0], tree.lean[1],
    packed(treeColor(form.bark[0]).map((c, i) => c * tree.tint[i]! * .96)), packed(treeColor(form.bark[1])), blossom ? packed(blossom) : leafColor,
    packed(TWIG.map((c, i) => c * (.9 + .1 * tree.tint[i]!))), leafColor, (OWN_LEAF.has(tree.kind) ? base : 0) + layers - 1, farPicture(tree.kind, !!blossom), tree.variant,
    tree.density, base + tree.variant * 2, STAGES.indexOf(state.stage), 0], at);
  return fresh && state.young && GROWN_KINDS[tree.kind] ? "young" : state.stage;
}

// Far under the ground, where a tree left out is never seen.
const GONE = -1000;

/** Remaps full-map replanted tree indices to `map`'s indices when `map` is cropped, dropping trees outside the crop. */
export function remapReplanted(
  map: CityMap,
  read: () => ReadonlyMap<number, Point2 | null> | undefined,
): () => ReadonlyMap<number, Point2 | null> | undefined {
  const crop = croppedMapInfo(map);
  if (!crop) return read;
  const localBySource = new Map<number, number>(crop.treeSourceIndex.map((source, local) => [source, local]));
  let lastRaw: ReadonlyMap<number, Point2 | null> | undefined;
  let lastMapped: ReadonlyMap<number, Point2 | null> | undefined;
  return () => {
    const raw = read();
    if (raw === lastRaw) return lastMapped;
    lastRaw = raw;
    if (!raw) return (lastMapped = undefined);
    const mapped = new Map<number, Point2 | null>();
    for (const [source, at] of raw) {
      const local = localBySource.get(source);
      if (local === undefined) continue;
      mapped.set(local, at && pointInBox(at, map.bounds) && pointInRing(at, crop.outline) ? at : null);
    }
    return (lastMapped = mapped);
  };
}

/** The map's trees as a field, or null for an empty page. `replanted` gives other places for some, from when it knows them. */
export function cityTreeField(map: CityMap, skip?: ReadonlySet<number>, replanted?: () => ReadonlyMap<number, Point2 | null> | undefined): TreeSource | null {
  return finishSteps(cityTreeFieldSteps(map, skip, replanted));
}

// For a phone, include the first day's instance data in the planting budget.
// A direct call still builds the colours only when the view asks for them.
export function* cityTreeFieldSteps(map: CityMap, skip?: ReadonlySet<number>, replanted?: () => ReadonlyMap<number, Point2 | null> | undefined, firstDay?: number): WorkSteps<TreeSource | null> {
  const count = map.trees.length;
  if (!count) return null;
  const planted: PlantedTree[] = [], cells: TreeCell[] = [], byCell = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    if (firstDay !== undefined && i && i % 128 === 0) yield;
    const raw = plantTree(map, i), width = birHakeimCrownWidth(map, raw);
    const tree = width === raw.width ? raw : { ...raw, width };
    planted.push(tree);
    if (skip?.has(i) || insideParisBirHakeimCanopy(map, tree.x, tree.z)) continue;
    const key = Math.floor(tree.x / TREE_CELL) + "," + Math.floor(tree.z / TREE_CELL), list = byCell.get(key);
    if (list) list.push(i);
    else byCell.set(key, [i]);
  }
  let indexed = 0;
  for (const trees of byCell.values()) {
    if (firstDay !== undefined && indexed >= 128) { yield; indexed = 0; }
    indexed += trees.length;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, floor = Infinity, ceiling = -Infinity;
    for (const i of trees) {
      const t = planted[i]!, reach = t.height * (t.width * .6 + .012 + Math.hypot(t.lean[0], t.lean[1]));
      x0 = Math.min(x0, t.x - reach); x1 = Math.max(x1, t.x + reach); z0 = Math.min(z0, t.z - reach); z1 = Math.max(z1, t.z + reach);
      floor = Math.min(floor, t.y); ceiling = Math.max(ceiling, t.y + t.height);
    }
    cells.push({ box: [x0, x1, z0, z1], floor, ceiling, trees });
  }
  let day = NaN, look = "", places: ReturnType<NonNullable<typeof replanted>>, stages: Uint8Array, instances: Float32Array;
  function* fill(on: number, moved: typeof places): WorkSteps<void> {
    [day, places, look] = [on, moved, renderLook()];
    stages = new Uint8Array(count);
    instances = new Float32Array(count * trafficInstanceFloats);
    for (let i = 0; i < count; i++) {
      if (i % 128 === 0) yield;
      stages[i] = STAGES.indexOf(treeInstance(planted[i]!, on, instances, i * trafficInstanceFloats, look === "detailed"));
    }
    for (const [i, at] of moved ?? []) instances.set(at ? [at[0], planted[i]!.y, at[1]] : [planted[i]!.x, GONE, planted[i]!.z], i * trafficInstanceFloats);
  }
  if (firstDay !== undefined) yield* fill(firstDay, replanted?.());
  const settle = (on: number): void => {
    const moved = replanted?.();
    if (on !== day || moved !== places || look !== renderLook()) finishSteps(fill(on, moved));
  };
  return {
    cells, count, stride: trafficInstanceFloats,
    model(tree, lod, on) {
      settle(on);
      const t = planted[tree]!;
      return treeModel(t.kind, STAGES[stages[tree]!]!, lod === TREE_FAR ? "far" : lod === TREE_CLOSE ? "close" : "near", t.variant, inBlossom(instances, tree), t.height * CITY_UNIT);
    },
    ...(planted.some(tree => GROWN_KINDS[tree.kind]) && { pictured: tree => renderLook() === "detailed" && !!GROWN_KINDS[planted[tree]!.kind] }),
    ...(replanted && { places: replanted }),
    instances(on) {
      settle(on);
      return instances;
    },
  };
}
