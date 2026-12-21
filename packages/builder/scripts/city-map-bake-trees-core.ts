// Gives a baked map the trees of its city's open tree register (city-trees-fetch.ts) with their kind and height: every
// register tree inside the map's outline, and the mapped trees the register does not know (a private courtyard's,
// most of them), which keep their place and are drawn as one of the common garden kinds. Pure: register and map in,
// the map's tree columns out. Running it again on its own output changes nothing.
import { TREE_KINDS, registerHeightM, treeKindOf, type TreeKind } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { MAP_QUANTUM } from "../src/worlds/engines/street/layout/city-map-format.ts";

// A register's tree: its height as a class ("d. 12 tot 15 m.", Amsterdam) or in metres (`heightM`, Berlin).
export interface RegisterTree { id: number | string; lon: number; lat: number; species: string; height: string; year: number; heightM?: number }
type P = readonly [number, number];

// A mapped tree this near a register tree (units, 8.4 m) is that tree surveyed twice: the register's place wins. So a
// second bake, whose mapped trees are the first's, drops the register trees it put there and keeps the rest. Amsterdam's
// mapped trees lie up to about 8 m from the register's, in every direction: under a 2 unit cut, 760 of them stood 2 to
// 3.5 units off a register tree, against about 20 per quarter unit farther out, each drawn again as a garden kind.
export const SAME_TREE = 3.5;

export interface BakedTrees {
  trees: [number, number][];
  // Per tree, in the order of `trees`: its kind (an index into TREE_KINDS) and height in whole metres (0 unknown).
  kind: number[];
  height: number[];
  counts: Record<TreeKind, number>;
  register: number;
  mapped: number;
}

const snap = (v: number): number => Math.round(v * MAP_QUANTUM) / MAP_QUANTUM;

/** The map's trees after the register: `inside` says whether a point lies within the map's outline. */
export function bakeTrees(register: readonly RegisterTree[], mapped: readonly P[], project: (lat: number, lon: number) => P,
  inside: (p: P) => boolean): BakedTrees {
  const kept = register.map((t) => ({ at: project(t.lat, t.lon), t })).filter(({ at }) => inside(at))
    .map(({ at, t }) => ({ at: [snap(at[0]), snap(at[1])] as [number, number], kind: treeKindOf(t.species), height: Math.round(t.heightM ?? registerHeightM(t.height)) }));
  const grid = new Map<string, P[]>(), cell = SAME_TREE;
  const key = (x: number, z: number): string => Math.floor(x / cell) + "," + Math.floor(z / cell);
  for (const { at } of kept) {
    const k = key(at[0], at[1]);
    const list = grid.get(k);
    if (list) list.push(at);
    else grid.set(k, [at]);
  }
  const nearest = ([x, z]: P): number => {
    let best = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
      for (const p of grid.get(Math.floor(x / cell) + dx + "," + (Math.floor(z / cell) + dz)) ?? []) best = Math.min(best, Math.hypot(p[0] - x, p[1] - z));
    return best;
  };
  const own = mapped.filter((p) => inside(p) && nearest(p) >= SAME_TREE)
    .map((p) => ({ at: [p[0], p[1]] as [number, number], kind: "unknown" as TreeKind, height: 0 }));
  const all = [...kept, ...own].sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
  const counts = Object.fromEntries(TREE_KINDS.map((k) => [k, 0])) as Record<TreeKind, number>;
  for (const t of all) counts[t.kind]++;
  return {
    trees: all.map((t) => t.at), kind: all.map((t) => TREE_KINDS.indexOf(t.kind)), height: all.map((t) => t.height), counts,
    register: kept.length, mapped: own.length,
  };
}
