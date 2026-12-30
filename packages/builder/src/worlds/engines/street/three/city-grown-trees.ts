// The Detailed look's trees: limbs with round bark and roots, and twigs that carry a picture of scanned leaves
// (shared/three/grown-tree.ts, tree-foliage-chunks.ts). A vertex is 6 numbers: place, then what it wears:
//   a leaf corner: minus the twig's share of sky, u, 512 + 2 * picture + v, and 256 more for flowers
//   a bark corner: its normal in one number, u, 1024 + 64 * picture + v
import type { GrownTree } from "../../../shared/three/index.ts";
import { TWIG_FLOATS } from "../../../shared/three/index.ts";
import type { LeafStage } from "../layout/city-tree-plan.ts";

/** The pictures of a kind in trees/grown/foliage.ktx2, and the share of its height after which its bark repeats. All kinds share the bare
 *  twigs. In blossom a cherry wears `flowers`, and `farFlowers` in the distance. `of`: the kind whose
 *  trees it borrows. `open`: the least share of the sky a twig sees, for a kind with an airy crown. */
export const GROWN_KINDS: Readonly<Record<string, { leaves: number; twigs: number; bark: number; far: number; repeat: number; flowers?: number; farFlowers?: number; of?: string; open?: number }>> = {
  elm: { leaves: 0, twigs: 1, bark: 2, far: 3, repeat: .032 },
  linden: { leaves: 4, twigs: 1, bark: 5, far: 6, repeat: .04 },
  plane: { leaves: 7, twigs: 1, bark: 8, far: 9, repeat: .07, open: .18 },
  cherry: { leaves: 0, twigs: 1, bark: 5, far: 10, repeat: .08, flowers: 11, farFlowers: 12 },
  blossom: { leaves: 0, twigs: 1, bark: 5, far: 10, repeat: .08, flowers: 11, farFlowers: 12, of: "cherry" },
  chestnut: { leaves: 13, twigs: 1, bark: 5, far: 14, repeat: .045 },
  oak: { leaves: 15, twigs: 1, bark: 2, far: 16, repeat: .032 },
  birch: { leaves: 17, twigs: 1, bark: 18, far: 19, repeat: .05 },
};

// Far twigs are fewer and larger; the crown keeps its cover.
export interface Step { twigs: number; grow: number; thinnest: number; sides: readonly [number, number, number] }
const CLOSE: Step = { twigs: .9, grow: 1, thinnest: 0, sides: [14, 6, 3] };
const NEAR: Step = { twigs: .33, grow: 1.55, thinnest: .0032, sides: [8, 4, 3] };
const INSET = .004;

export function grownModel(tree: GrownTree, kind: string, stage: LeafStage, close: boolean, blooming = false): Float32Array {
  const look = GROWN_KINDS[kind]!, step = close ? CLOSE : NEAR, out: number[] = [];
  woodOf(tree, look, step, out);
  const count = Math.floor(tree.twigs.length / TWIG_FLOATS * step.twigs * (stage === "sparse" && !blooming ? .45 : 1));
  const open = look.open ?? 0, layer = blooming ? 768 + 2 * look.flowers! : 512 + 2 * (stage === "bare" ? look.twigs : look.leaves), t = tree.twigs;
  const order = Array.from({ length: count }, (_, i) => i * TWIG_FLOATS);
  // The crown's skin first: it hides what lies behind it from the graphics card.
  const out2 = (i: number): number => Math.hypot(t[i]! + t[i + 3]! * .03, t[i + 1]! - .62, t[i + 2]! + t[i + 5]! * .03);
  order.sort((a, b) => out2(b) - out2(a));
  for (const i of order) {
    const [px, py, pz, dx, dy, dz, nx, ny, nz] = t.subarray(i, i + 9), long = t[i + 9]! * step.grow, sky = -open - (1 - open) * t[i + 10]!;
    const sx = (dy! * nz! - dz! * ny!) * long / 2, sy = (dz! * nx! - dx! * nz!) * long / 2, sz = (dx! * ny! - dy! * nx!) * long / 2;
    const cell = i / TWIG_FLOATS % 4, u0 = (cell % 2) / 2 + INSET, v0 = (cell >> 1) / 2 + INSET, wide = .5 - 2 * INSET;
    const corner = (side: number, up: number): void => {
      out.push(px! + dx! * long * up + sx * side, py! + dy! * long * up + sy * side, pz! + dz! * long * up + sz * side,
        sky, u0 + wide * (side + 1) / 2, layer + v0 + wide * (1 - up));
    };
    corner(-1, 0); corner(1, 0); corner(1, 1);
    corner(-1, 0); corner(1, 1); corner(-1, 1);
  }
  return new Float32Array(out);
}

/** A direction as one whole number a float keeps exactly. */
function packed(x: number, y: number, z: number): number {
  const long = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / long, b = z / long;
  if (y < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
  return Math.round((a * .5 + .5) * 4095) * 4096 + Math.round((b * .5 + .5) * 4095) + 1;
}

/** Round limbs with bark: a line of nodes each, the bole first. `heavy`: how much thicker the boughs become than the file says. */
export function woodOf(tree: GrownTree, { bark: picture, repeat }: { bark: number; repeat: number }, step: Step, out: number[], heavy = .4): void {
  let from = 0;
  tree.chains.forEach((length, chain) => {
    let nodes = Array.from({ length }, (_, i) => tree.nodes.subarray((from + i) * 4, (from + i) * 4 + 4) as ArrayLike<number>);
    from += length;
    if (nodes[1]![3]! < step.thinnest) return;
    // A twig bends in fewer places than a limb.
    if (nodes[1]![3]! < .0028) nodes = nodes.filter((_, i) => i % 2 === 0 || i === length - 1);
    // The boughs of a street tree are heavy: they keep more of the bole's thickness than its twigs do.
    if (chain) nodes = nodes.map(n => [n[0]!, n[1]!, n[2]!, n[3]! * (1 + heavy * Math.min(1, Math.max(0, (n[3]! - .002) / .005)))]);
    // The bole stands on its roots: five of them swell out of its foot.
    if (chain === 0) {
      const [foot, next] = [nodes[0]!, nodes[1]!], lerp = (y: number): number[] => [0, 1, 2, 3].map(a => foot[a]! + (next[a]! - foot[a]!) * y / next[1]!);
      nodes = [...[-.012, 0, .006, .014, .028, .05].filter(y => y < next[1]!).map(lerp), ...nodes.slice(1)];
    }
    const thick = nodes[Math.min(1, nodes.length - 1)]![3]!, sides = chain === 0 ? step.sides[0] : thick > .004 ? step.sides[1] : step.sides[2];
    const around = Math.max(1, Math.round(2 * Math.PI * thick / repeat)), rings: number[][] = [];
    let ax = 1, ay = 0, az = 0, v = 0;
    nodes.forEach((node, k) => {
      const before = nodes[Math.max(0, k - 1)]!, after = nodes[Math.min(nodes.length - 1, k + 1)]!;
      let dx = after[0]! - before[0]!, dy = after[1]! - before[1]!, dz = after[2]! - before[2]!;
      const long = Math.hypot(dx, dy, dz) || 1;
      dx /= long; dy /= long; dz /= long;
      if (!k && Math.abs(dx) > .9) [ax, ay, az] = [0, 0, 1];
      // The frame of the ring before, turned as little as the bend asks.
      const along = ax * dx + ay * dy + az * dz;
      ax -= dx * along; ay -= dy * along; az -= dz * along;
      const l = Math.hypot(ax, ay, az) || 1;
      ax /= l; ay /= l; az /= l;
      const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax;
      if (k) v += Math.hypot(node[0]! - before[0]!, node[1]! - before[1]!, node[2]! - before[2]!) / repeat;
      const y = Math.max(0, node[1]!), foot = chain === 0 ? Math.exp(-y / .013) : 0, high = chain === 0 ? Math.exp(-y / .05) : 0, ring: number[] = [];
      for (let s = 0; s <= sides; s++) {
        const turn = s / sides * 2 * Math.PI, c = Math.cos(turn), n = Math.sin(turn);
        const root = Math.max(0, Math.cos(turn * 5 + 1.3 * Math.sin(turn + 2))) ** 1.5;
        const r = node[3]! * (1 + foot * (.18 + .75 * root) + high * .16 * (root - .3));
        const x = ax * c + bx * n, up = ay * c + by * n, z = az * c + bz * n;
        ring.push(node[0]! + x * r, node[1]! + up * r, node[2]! + z * r, packed(x, up + foot * .5, z), around * s / sides, 1024 + 64 * picture + v);
      }
      rings.push(ring);
    });
    for (let k = 1; k < rings.length; k++) for (let s = 0; s < sides; s++) {
      const a = rings[k - 1]!, b = rings[k]!, i = s * 6, corner = (r: number[], at: number): void => { for (let q = 0; q < 6; q++) out.push(r[at + q]!); };
      corner(a, i); corner(b, i); corner(b, i + 6);
      corner(a, i); corner(b, i + 6); corner(a, i + 6);
    }
  });
}
