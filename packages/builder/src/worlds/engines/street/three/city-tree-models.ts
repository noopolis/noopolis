// Near trees load a species at a time. Middle-distance crowns also stand in
// during that load. All three bands share the same fork, palette and lean.
import { seeded, type LeafStage } from "../layout/city-tree-plan.ts";
import { TREE_FORMS, type TreeKind } from "../layout/city-tree-species.ts";
import type { Point3 } from "../../../shared/layout/index.ts";
import { treeAsset } from "../../../shared/three/index.ts";
import { clump, leafPaint, limb, slotPaint, TREE_SLOTS, TreeMesh, type Paint } from "./city-tree-parts.ts";

export type TreeLod = "near" | "mid" | "far";
export type DrawnKind = Exclude<TreeKind, "unknown">;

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
    out[at++] = slot ? -shade : 0;
    out[at++] = bark ? 0 : 1;
  }
  return out.subarray(0, at);
}

const bark = (i: number): Paint => slotPaint(TREE_SLOTS.bark, .77 + .1 * (i % 3));

// Two vertical silhouette cards and a horizontal one for views from above.
function cards(m: TreeMesh, r: number, fork: number, peak: number, bare: boolean): void {
  for (const a of [0, Math.PI / 2]) {
    const point = (x: number, y: number): Point3 => [Math.cos(a) * x * r, y, Math.sin(a) * x * r];
    m.tri(point(-.08, 0), point(.08, 0), point(0, .85), bark(1));
    if (bare) {
      for (const side of [-1, 1]) m.tri(point(-.06, fork), point(.06, fork), point(side * .75, .85), bark(0));
    } else {
      const l = point(-1, peak), h = point(1, peak);
      m.tri(l, h, point(0, 1), leafPaint(.84), leafPaint(.92), leafPaint(1.13));
      m.tri(l, h, point(0, fork), leafPaint(.84), leafPaint(.92), leafPaint(.55));
    }
  }
  if (!bare) for (const sign of [-1, 1]) m.tri([-r, peak, 0], [r, peak, 0], [0, peak, sign * r], leafPaint(.95));
}

function simple(kind: DrawnKind, stage: LeafStage, far: boolean): Float32Array {
  const m = new TreeMesh(), { width, form, trunk } = TREE_FORMS[kind];
  const r = width * (stage === "sparse" ? .39 : .5), span = 1 - trunk;
  const tapered = form === "egg" || form === "cone", column = form === "column" || form === "narrow";
  const high = form === "vase" || kind === "umbrella" || form === "broad";
  const peak = trunk + span * (tapered ? .32 : high ? .64 : .48);
  if (far) {
    cards(m, r, trunk, peak, stage === "bare");
    return m.result();
  }
  const fork: Point3 = [0, trunk, 0], random = seeded(kind.charCodeAt(0) + kind.length * 721);
  limb(m, [0, 0, 0], [0, .84, 0], .027, .006, 4, bark);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, h = i / 6, reach = r * (column ? .19 : .62) * (tapered ? 1 - h : 1 - h * h);
    const y = trunk + span * (high ? .39 + h * .49 : .24 + h * .62);
    const at: Point3 = [Math.cos(a) * reach, y, Math.sin(a) * reach];
    if (stage === "bare") {
      limb(m, fork, [at[0] * 1.38, Math.min(1, y + .1), at[2] * 1.38], .013, .002, 3, bark);
    } else {
      const radius = r * (column ? .82 : .49) * (tapered ? 1 - h * .72 : 1);
      const vertical = Math.min((1 - y) / 1.21, span * (form === "weeping" ? .42 : .29));
      clump(m, { at, r: radius, ry: vertical, lumps: .21, low: .57 + h * .12, high: 1 + h * .14 }, random);
    }
  }
  return m.result();
}

const cache = new Map<string, Float32Array>();
export function treeModel(kind: DrawnKind, stage: LeafStage, lod: TreeLod, variant: number): Float32Array {
  const asset = lod === "near" ? treeAsset(kind, variant) : undefined;
  const key = kind + "/" + stage + "/" + (asset ? variant : lod === "far" ? "far" : "mid");
  let model = cache.get(key);
  if (!model) {
    model = asset ? branches(kind, asset, stage) : simple(kind, stage, lod === "far");
    cache.set(key, model);
  }
  return model;
}
