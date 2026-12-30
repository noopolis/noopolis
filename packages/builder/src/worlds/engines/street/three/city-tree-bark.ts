// The Detailed look's bark on the trees that are not grown (city-grown-trees.ts). Their files hold trunk and limbs as open
// tubes of three to eight flat sides. Each tube is read back as a line of nodes with their thickness, and drawn round
// again with scanned bark.
import type { TreeKind } from "../layout/city-tree-species.ts";
import { TREE_FORMS } from "../layout/city-tree-species.ts";
import { woodOf, type Step } from "./city-grown-trees.ts";

const CLOSE: Step = { twigs: 0, grow: 1, thinnest: 0, sides: [14, 6, 3] };
const NEAR: Step = { twigs: 0, grow: 1, thinnest: 0, sides: [9, 4, 3] };
// Layers of trees/grown/foliage.ktx2: deep furrows for these kinds, fine ridges for the others. Metres of bark in a picture.
const FURROWED: ReadonlySet<TreeKind> = new Set(["maple", "oak", "robinia", "willow", "poplar", "pine", "umbrella", "conifer", "cypress", "tipa"]);
const METRES = .5;
// A tube that ends below this share of the height is a root.
const GROUND = .05;
// Below this share it has no boughs yet.
const FORK = .3;
// These are drawn as they are: a birch is white, a palm has rings, an olive is knotted, a silk floss swells like a bottle.
const OWN: ReadonlySet<TreeKind> = new Set(["birch", "palm", "olive", "silk-floss"]);

/** `model` (6 floats a corner; wood has 0 in the last) with round wood. */
export function roundWood(kind: TreeKind, model: Float32Array, close: boolean): Float32Array {
  if (OWN.has(kind)) return model;
  const wood: number[] = [], rest: number[] = [];
  for (let i = 0; i < model.length; i += 18) (model[i + 5]! <= 0 ? wood : rest).push(i);
  let tubes = tubesOf(model, wood);
  // The bole is the longest tube that stands on the ground, and it starts there, also where its fork is thicker than its
  // foot. Round wood grows its own roots, so those of the file go.
  const ends = (tube: readonly number[][]): number[] => [tube[0]![1]!, tube.at(-1)![1]!].sort((a, b) => a - b);
  const standing = tubes.filter(t => ends(t)[0]! < GROUND), bole = standing.sort((a, b) => ends(b)[1]! - ends(a)[1]!)[0];
  if (bole) {
    if (bole[0]![1]! > bole.at(-1)![1]!) bole.reverse();
    // It has no belly: some files draw it wide around the roots. Its foot is wide already or pinched.
    for (let i = bole.findLastIndex(n => n[1]! < FORK) - 1; i > 0; i--) bole[i]![3] = Math.min(bole[i]![3]!, 1.12 * bole[i + 1]![3]!);
    const foot = Math.max(bole[1]![3]!, .8 * (bole[2] ?? bole[1]!)[3]!);
    bole[0]![3] = foot; bole[1]![3] = foot;
    tubes = [bole, ...tubes.filter(t => t !== bole && ends(t)[1]! >= GROUND)];
  }
  const out: number[] = [], nodes = new Float32Array(tubes.flat(2));
  woodOf({ twigs: new Float32Array(0), nodes, chains: tubes.map(t => t.length) },
    { bark: FURROWED.has(kind) ? 2 : 5, repeat: METRES / TREE_FORMS[kind].heightM }, close ? CLOSE : NEAR, out, 0);
  const round = new Float32Array(out.length + rest.length * 18);
  round.set(out);
  rest.forEach((from, k) => round.set(model.subarray(from, from + 18), out.length + k * 18));
  return round;
}

/** The tubes as lines of [x, y, z, radius], each from its thicker end. */
function tubesOf(model: Float32Array, wood: readonly number[]): number[][][] {
  const ids = new Map<string, number>(), at: number[][] = [], next: Set<number>[] = [], edges = new Map<string, number>();
  for (const face of wood) {
    const corners = [face, face + 6, face + 12].map(i => {
      const point = [model[i]!, model[i + 1]!, model[i + 2]!], key = point.map(v => Math.round(v * 1e4)).join();
      let id = ids.get(key);
      if (id === undefined) { ids.set(key, id = at.length); at.push(point); next.push(new Set()); }
      return id;
    });
    corners.forEach((a, k) => {
      const b = corners[(k + 1) % 3]!, edge = Math.min(a, b) + "," + Math.max(a, b);
      if (a === b) return;
      next[a]!.add(b); next[b]!.add(a);
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    });
  }
  // An edge with one face lies on the rim of an open end.
  const rim = new Map<number, number[]>();
  for (const [edge, faces] of edges) if (faces === 1) {
    const [a, b] = edge.split(",").map(Number) as [number, number];
    for (const [p, q] of [[a, b], [b, a]] as const) (rim.get(p) ?? rim.set(p, []).get(p)!).push(q);
  }
  const seen = new Uint8Array(at.length), tubes: number[][][] = [];
  for (const start of rim.keys()) {
    if (seen[start]) continue;
    let ring = [start];
    seen[start] = 1;
    for (let k = 0; k < ring.length; k++) for (const q of rim.get(ring[k]!)!) if (!seen[q]) { seen[q] = 1; ring.push(q); }
    const line: number[][] = [];
    while (ring.length) {
      const middle = [0, 1, 2].map(a => ring.reduce((sum, i) => sum + at[i]![a]!, 0) / ring.length);
      line.push([...middle, ring.reduce((sum, i) => sum + Math.hypot(...at[i]!.map((v, a) => v - middle[a]!)), 0) / ring.length]);
      const after: number[] = [];
      for (const i of ring) for (const q of next[i]!) if (!seen[q]) { seen[q] = 1; after.push(q); }
      ring = after;
    }
    if (line.length > 1) tubes.push(line[0]![3]! < line.at(-1)![3]! ? line.reverse() : line);
  }
  return tubes;
}
