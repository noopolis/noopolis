// Each tree of a real map as it stands: its kind (a register's, or a garden kind for one it does not know), and its
// own height, crown width, clear trunk, lean, turn, branch clumps (a model variant) and colour, all drawn from a seed
// that is the tree's id: its place on the map, quantised as the file stores it. The same tree is the same on every
// visit and every machine, and no two neighbours match. Its leaves follow the day of the year (`leafState`). Pure.
import { CITY_UNIT, MAP_QUANTUM } from "./city-map-format.ts";
import type { CityMap } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { gardenKinds, TREE_FORMS, type TreeKind } from "./city-tree-species.ts";
import { sampleHorizonElevation } from "./pompeii-hinterland.ts";

/** Branch clump arrangements each kind's near model comes in. */
export const TREE_VARIANTS = 3;

export interface PlantedTree {
  id: number;
  kind: Exclude<TreeKind, "unknown">;
  variant: number;
  x: number;
  y: number;
  z: number;
  // Height in units, the crown's width over the height, the share of the height that is bare trunk.
  height: number;
  width: number;
  trunk: number;
  // cos and sin of its turn about its trunk, and how far its top leans, in units per unit of height, east and south.
  turn: readonly [number, number];
  lean: readonly [number, number];
  // Its own shift of leaf colour (multipliers) and of its leaves' year in days; which of its kind's leaf tones it takes.
  tint: readonly [number, number, number];
  phase: number;
  tone: number;
  density: number;
  south: boolean;
}

/** A tree's id: its quantised place, hashed to 32 bits. */
export function treeId(x: number, z: number): number {
  let h = Math.imul(Math.round(x * MAP_QUANTUM) | 0, 0x9e3779b1) ^ Math.imul(Math.round(z * MAP_QUANTUM) | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A stream of numbers in [0, 1) from a seed (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (r: () => number, lo: number, hi: number): number => lo + (hi - lo) * r();

/** The tree at `index` of a map: from its kind and register height when the map has them, its own seed otherwise. */
export function plantTree(map: CityMap, index: number): PlantedTree {
  const [x, z] = map.trees[index]!, id = treeId(x, z), r = seeded(id);
  const mapped = map.treeKinds?.[index] ?? "unknown";
  const mix = gardenKinds(map.city);
  const kind: PlantedTree["kind"] = mapped === "unknown" ? mix[Math.floor(r() * mix.length)]! : mapped;
  const form = TREE_FORMS[kind], known = map.treeHeights?.[index] ?? 0;
  // A register class spans a few metres: the tree stands anywhere in it; a tree of no class is its kind's usual height,
  // give or take a quarter, a garden tree a little smaller.
  const metres = known ? known * between(r, .88, 1.12) : form.heightM * between(r, mapped === "unknown" ? .6 : .75, mapped === "unknown" ? 1 : 1.2);
  const turn = r() * Math.PI * 2, tilt = Math.pow(r(), 2) * (kind === "willow" ? .1 : .05), towards = r() * Math.PI * 2;
  const tint: [number, number, number] = [between(r, .9, 1.1), between(r, .92, 1.08), between(r, .88, 1.08)];
  const b = map.bounds;
  const outsideBounds = !!b && (x < b[0] || x > b[1] || z < b[2] || z > b[3]);
  const groundH = outsideBounds && map.horizon ? sampleHorizonElevation(map, x, z) : map.hasTerrain ? map.groundOffset(x, z) : 0;
  return {
    id, kind, variant: Math.floor(r() * TREE_VARIANTS), x, y: GROUND_Y + groundH, z,
    height: Math.max(2.5, metres) / CITY_UNIT, width: form.width * between(r, .85, 1.15), trunk: form.trunk * between(r, .85, 1.2),
    turn: [Math.cos(turn), Math.sin(turn)], lean: [Math.cos(towards) * tilt, Math.sin(towards) * tilt], tint,
    phase: Math.round(between(r, -7, 7)), tone: Math.floor(r() * form.leaves.summer.length),
    density: between(r, .84, 1.12), south: map.city === "buenos-aires" || map.city === "buenos-aires-almagro",
  };
}

/** Every tree of a map. */
export const plantTrees = (map: CityMap): PlantedTree[] => map.trees.map((_, i) => plantTree(map, i));

export type LeafStage = "bare" | "sparse" | "full";
export interface LeafState { stage: LeafStage; leaf: readonly [number, number, number]; blossom: boolean; /** Its leaves are out, but not long yet. */ young?: boolean }

// The species register uses a small fixed palette across thousands of trees.
type PaletteColor = readonly [number, number, number];
const colors = new Map<string, PaletteColor>();
export function treeColor(hex: string): PaletteColor {
  let color = colors.get(hex);
  if (!color) {
    const value = Number.parseInt(hex.slice(1), 16);
    colors.set(hex, color = [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]);
  }
  return color;
}
const mixRgb = (a: readonly number[], b: readonly number[], t: number): [number, number, number] =>
  [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, a[2]! + (b[2]! - a[2]!) * t];
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

// The share of spring in which the leaves are half as long as in summer.
const YOUNG = .6;

/** The Detailed look's year where it is finer than the register's: the first leaves' colour, and how many days before the
 *  register's day they open. */
export interface FineYear { fresh: string; early: number }
// A leaf gets old before it turns: over six weeks its green goes some way to olive.
const OLD_LEAF = treeColor("#5f5b2a"), OLD_DAYS = 42;

/** A tree's leaves on a day of the year (1 to 366): how full its crown is and their colour (its tint applied). */
export function leafState(tree: PlantedTree, day: number, fine?: FineYear): LeafState {
  const { leaves } = TREE_FORMS[tree.kind], out = leaves.out - (fine?.early ?? 0), d = (day + (tree.south ? 182 : 0) - tree.phase + 364) % 365 + 1, summer = treeColor(leaves.summer[tree.tone % leaves.summer.length]!);
  const tinted = (c: readonly number[]): [number, number, number] => [c[0]! * tree.tint[0], c[1]! * tree.tint[1], c[2]! * tree.tint[2]];
  if (leaves.evergreen) return { stage: "full", leaf: tinted(d < 80 || d > 330 ? mixRgb(summer, [.16, .22, .17], .25) : summer), blossom: false };
  if (d < out || d >= leaves.fall) return { stage: "bare", leaf: tinted(summer), blossom: false };
  const blossom = leaves.bloom ? d >= leaves.bloom[0] && d < leaves.bloom[1] : !!leaves.blossom && d < leaves.out + .7 * (leaves.full - leaves.out);
  if (d < leaves.full) {
    const t = clamp01((d - out) / (leaves.full - out));
    return { stage: t < .35 ? "sparse" : "full", leaf: tinted(mixRgb(treeColor(fine?.fresh ?? leaves.spring), summer, t * t)),
      blossom, young: t < YOUNG };
  }
  const green = fine ? mixRgb(summer, OLD_LEAF, .85 * clamp01(1 - (leaves.turn - d) / OLD_DAYS)) : summer;
  if (d < leaves.turn) return { stage: "full", leaf: tinted(green), blossom };
  const autumn = treeColor(leaves.autumn[tree.tone % leaves.autumn.length]!);
  const t = clamp01((d - leaves.turn) / (leaves.fall - leaves.turn));
  return { stage: t > .7 ? "sparse" : "full", leaf: tinted(mixRgb(green, autumn, clamp01(t * 1.6))), blossom };
}
