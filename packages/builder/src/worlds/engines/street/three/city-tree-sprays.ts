// The Detailed look's leaves on a near tree model. Each leaf plane, or each face of a kind modelled as solid lumps, becomes
// a spray of small leaves (tree-crown-chunks.ts), grown until the planes cover the crown. The planes deep inside, which the
// others hide, fall away, and the outer ones come first, so that they spare the graphics card what lies behind them.
import { seeded } from "../layout/city-tree-plan.ts";
import { TREE_FORMS, type TreeKind } from "../layout/city-tree-species.ts";

// The leaf in metres as it reads in a crown, and the leaf planes' area over the tree's height squared.
const LEAF = .17, NEEDLES = .1, COVER = 8, MOST = 1.7;
// The part of the crown's radius within which no plane is seen.
const HIDDEN = .32;
const NEEDLED: ReadonlySet<TreeKind> = new Set(["conifer", "pine", "cypress", "umbrella", "olive", "willow"]);

/** The model (6 floats a corner, branches() in city-tree-models.ts) with sprays for its leaves; `model` itself is spent. */
export function leafSprays(kind: TreeKind, model: Float32Array): Float32Array {
  // A palm's fronds are leaves as they are.
  if (kind === "palm") return model;
  const faces: number[] = [];
  let area = 0;
  const side = (i: number, a: number, b: number): number => model[i + a]! - model[i + b]!;
  const faceArea = (i: number): number => {
    const ux = side(i, 6, 0), uy = side(i, 7, 1), uz = side(i, 8, 2), vx = side(i, 12, 0), vy = side(i, 13, 1), vz = side(i, 14, 2);
    return .5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  };
  for (let i = 0; i < model.length; i += 18) if (model[i + 5]! > 0) { faces.push(i); area += faceArea(i); }
  if (!faces.length) return model;
  const r = seeded(faces.length), grow = Math.min(MOST, Math.max(1, Math.sqrt(COVER / area))), leaf = NEEDLED.has(kind) ? NEEDLES : LEAF;
  for (let f = 0; f < faces.length; f++) {
    const i = faces[f]!, solid = model[i + 5]! < 2;
    // The two halves of a leaf plane follow each other and share an edge.
    const plane = !solid && faces[f + 1] === i + 18 && shared(model, i, i + 18) ? [i, faces[++f]!] : [i];
    const corners = plane.flatMap(face => [face, face + 6, face + 12]), seed = 16 * (1 + Math.floor(r() * 60));
    const middle = (a: number): number => corners.reduce((sum, at) => sum + model[at + a]!, 0) / corners.length;
    const mid = [middle(0), middle(1), middle(2)], right = Math.floor(middle(4) * 2), up = Math.floor((middle(5) - 2) * 2);
    const across = Math.sqrt(faceArea(i) * 2) * grow * TREE_FORMS[kind].heightM, n = Math.min(15, Math.max(2, Math.round(across / leaf)));
    corners.forEach((at, k) => {
      // A solid face also tilts a little, so its neighbours stop being one smooth lump.
      for (let a = 0; a < 3; a++) model[at + a] = mid[a]! + (model[at + a]! - mid[a]!) * grow + (solid ? (r() - .5) * .05 : 0);
      const u = solid ? k / 2 : model[at + 4]! * 2 - right, v = solid ? k % 2 : (model[at + 5]! - 2) * 2 - up;
      // A flower keeps its palette slot and carries its shade behind the point.
      if (model[at + 3]! > 0) model[at + 3] = model[at + 3]! - model[at + 4]! / 2;
      model[at + 4] = seed + n * Math.min(.999, Math.max(.001, u));
      model[at + 5] = 2 + 16 * n + n * Math.min(.999, Math.max(0, v));
    });
  }
  return outerFirst(model, faces);
}

/** The wood, then the leaves from the crown's skin inwards, without the hidden ones. */
function outerFirst(model: Float32Array, faces: readonly number[]): Float32Array {
  const middle = (i: number, a: number): number => (model[i + a]! + model[i + 6 + a]! + model[i + 12 + a]!) / 3, ys = faces.map((i) => middle(i, 1));
  const low = ys.reduce((a, b) => Math.min(a, b)), high = ys.reduce((a, b) => Math.max(a, b)), wide = faces.reduce((most, i) => Math.max(most, Math.hypot(middle(i, 0), middle(i, 2))), 0);
  const depth = new Map(faces.map((i, f) => [i, Math.hypot(middle(i, 0) / wide, middle(i, 2) / wide, (2 * ys[f]! - low - high) / (high - low || 1))]));
  const kept = faces.filter((i) => depth.get(i)! > HIDDEN).sort((a, b) => depth.get(b)! - depth.get(a)!);
  const order = [...kept];
  for (let i = model.length - 18; i >= 0; i -= 18) if (!depth.has(i)) order.unshift(i);
  const out = new Float32Array(order.length * 18);
  order.forEach((from, k) => out.set(model.subarray(from, from + 18), k * 18));
  return out;
}

/** Two faces that have two corners in common. */
function shared(model: Float32Array, a: number, b: number): boolean {
  let same = 0;
  for (let i = 0; i < 18; i += 6) for (let j = 0; j < 18; j += 6)
    if (model[a + i] === model[b + j] && model[a + i + 1] === model[b + j + 1] && model[a + i + 2] === model[b + j + 2]) same++;
  return same === 2;
}
