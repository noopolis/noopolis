// Near variants share the register palette, one instance stream per mesh. A single cutout
// card covers all species and both distant bands, including while a near GLB is loading.
import type { LeafStage } from "../layout/city-tree-plan.ts";
import { TREE_FORMS, type TreeKind } from "../layout/city-tree-species.ts";
import { treeAsset, TREE_CARD } from "../../../shared/three/index.ts";

export type TreeLod = "near" | "far";
export type DrawnKind = Exclude<TreeKind, "unknown">;
const TREE_SLOTS = { bark: 1, mottle: 2, blossom: 3, twig: 4 } as const;

type Mesh = NonNullable<ReturnType<typeof treeAsset>>;

// Expand indexed vertices once per arrangement and season. The bare model
// keeps the complete skeleton. The sparse model drops the outer leaf sprays.
function branches(kind: DrawnKind, mesh: Mesh, stage: LeafStage): Float32Array {
  const { width, trunk } = TREE_FORMS[kind], out = new Float32Array(mesh.indices.length * 6);
  let at = 0;
  for (const i of mesh.indices) {
    const part = mesh.parts[mesh.partOf[i]!]!, bark = part === "wood" || part === "twig";
    if (!bark && (stage === "bare" || (stage === "sparse" && part === "edge"))) continue;
    const shade = mesh.fields[i * 4]! * 1.4, y = mesh.positions[i * 3 + 1]!;
    const slot = part === "twig" ? TREE_SLOTS.twig : bark ? mesh.fields[i * 4 + 1] ? TREE_SLOTS.mottle : TREE_SLOTS.bark
      : part === "flower" ? TREE_SLOTS.blossom : 0;
    out[at++] = mesh.positions[i * 3]! * width;
    out[at++] = y < .3 ? y * trunk / .3 : trunk + (y - .3) * (1 - trunk) / .7;
    out[at++] = mesh.positions[i * 3 + 2]! * width;
    out[at++] = slot || -shade;
    // A positive U identifies a textured spray. Blender's solid foliage always stores zero there.
    const u = mesh.fields[i * 4 + 2]!;
    out[at++] = slot ? -shade : u;
    out[at++] = bark ? 0 : u ? 2 + mesh.fields[i * 4 + 3]! : 1;
  }
  return out.subarray(0, at);
}

const cache = new Map<string, Float32Array>();
export function treeModel(kind: DrawnKind, stage: LeafStage, lod: TreeLod, variant: number): Float32Array {
  const asset = lod === "near" && treeAsset(kind, variant);
  if (!asset) return TREE_CARD;
  const key = kind + "/" + stage + "/" + variant;
  let model = cache.get(key);
  if (!model) cache.set(key, model = branches(kind, asset, stage));
  return model;
}
