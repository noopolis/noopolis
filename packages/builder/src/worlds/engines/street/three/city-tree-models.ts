// Near variants share the register palette, one instance stream per mesh. A single cutout
// card covers all species and both distant bands, including while a near GLB is loading.
import { renderLook } from "../../../core/index.ts";
import type { LeafStage } from "../layout/city-tree-plan.ts";
import { TREE_FORMS, type TreeKind } from "../layout/city-tree-species.ts";
import { grownTree, treeAsset, TREE_CARD } from "../../../shared/three/index.ts";
import { GROWN_KINDS, grownHeight, grownModel, type GrownStage } from "./city-grown-trees.ts";
import { roundWood } from "./city-tree-bark.ts";
import { leafSprays } from "./city-tree-sprays.ts";

export type TreeLod = "close" | "near" | "far";
export type DrawnKind = Exclude<TreeKind, "unknown">;
const TREE_SLOTS = { bark: 1, mottle: 2, blossom: 3, twig: 4 } as const;

type Mesh = NonNullable<ReturnType<typeof treeAsset>>;

// These keep the trunk of their model: a palm has no fork, an olive is knotted, a silk floss swells like a bottle.
const OWN_BOLE: ReadonlySet<TreeKind> = new Set(["palm", "olive", "silk-floss"]);

// Expand indexed vertices once per arrangement and season. The bare model
// keeps the complete skeleton. The sparse model drops the outer leaf sprays.
// A street elm of 15 m has a bole of 40 to 45 cm, and its roots lie under the bricks: no wide foot. The bole takes the
// model's own thickness again where it forks.
const BOLE = .0142, FOOT = .1, THIN = .82, FORK = [.18, .34] as const;
/** How much closer to the axis a bark point at height y of the model stands when the foot is held to the bole. */
const footed = (r: number, y: number, width: number): number => {
  if (y >= FOOT) { const t = Math.min(1, Math.max(0, (y - FORK[0]) / (FORK[1] - FORK[0]))); return THIN + (1 - THIN) * t * t * (3 - 2 * t); }
  const most = BOLE / width * (1 + .22 * (1 - Math.max(0, y) / FOOT) ** 2);
  return r * THIN > most ? most / r : THIN;
};

function branches(kind: DrawnKind, mesh: Mesh, stage: LeafStage, slim: boolean): Float32Array {
  const { width, trunk } = TREE_FORMS[kind], out = new Float32Array(mesh.indices.length * 6);
  let at = 0;
  for (const i of mesh.indices) {
    const part = mesh.parts[mesh.partOf[i]!]!, bark = part === "wood" || part === "twig";
    if (!bark && (stage === "bare" || (stage === "sparse" && part === "edge"))) continue;
    const shade = mesh.fields[i * 4]! * 1.4, y = mesh.positions[i * 3 + 1]!;
    const slot = part === "twig" ? TREE_SLOTS.twig : bark ? mesh.fields[i * 4 + 1] ? TREE_SLOTS.mottle : TREE_SLOTS.bark
      : part === "flower" ? TREE_SLOTS.blossom : 0;
    const pull = slim && part === "wood" ? footed(Math.hypot(mesh.positions[i * 3]!, mesh.positions[i * 3 + 2]!), y, width) : 1;
    out[at++] = mesh.positions[i * 3]! * width * pull;
    out[at++] = y < .3 ? y * trunk / .3 : trunk + (y - .3) * (1 - trunk) / .7;
    out[at++] = mesh.positions[i * 3 + 2]! * width * pull;
    out[at++] = slot || -shade;
    // A positive U identifies a textured spray. Blender's solid foliage always stores zero there.
    const u = mesh.fields[i * 4 + 2]!;
    out[at++] = slot ? -shade : u;
    out[at++] = bark ? 0 : u ? 2 + mesh.fields[i * 4 + 3]! : 1;
  }
  return out.slice(0, at);
}

const cache = new Map<string, Float32Array>();
export function treeModel(kind: DrawnKind, state: GrownStage, lod: TreeLod, variant: number, blossom = false, metres = TREE_FORMS[kind].heightM): Float32Array {
  if (lod === "far") return TREE_CARD;
  const detailed = renderLook() === "detailed";
  if (detailed && GROWN_KINDS[kind]) {
    const { of, flowers, leaves } = GROWN_KINDS[kind], tall = grownHeight(metres), blooming = blossom && flowers !== undefined;
    const tree = grownTree(of ?? kind, variant), key = "grown/" + (of ?? kind) + "/" + leaves[0] + "/" + (blooming ? "bloom" : state) + "/" + variant + "/" + lod + "/" + tall;
    if (!tree) return TREE_CARD;
    let grown = cache.get(key);
    if (!grown) cache.set(key, grown = grownModel(tree, kind, state, lod === "close", blooming, tall));
    return grown;
  }
  const stage: LeafStage = state === "young" ? "sparse" : state;
  const asset = treeAsset(kind, variant);
  if (!asset) return TREE_CARD;
  const key = kind + "/" + stage + "/" + variant + (detailed ? "/detailed/" + lod : "");
  let model = cache.get(key);
  if (!model) {
    model = branches(kind, asset, stage, detailed && !OWN_BOLE.has(kind));
    if (detailed) {
      if (stage !== "bare") model = leafSprays(kind, model);
      model = roundWood(kind, model, lod === "close");
    }
    cache.set(key, model);
  }
  return model;
}
