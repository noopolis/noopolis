// The tree models, one set per kind (city-tree-species.ts), built once in code from each kind's form: a near model
// (a tapered trunk forking into limbs under lumpy leaf clumps set out as the kind grows, in TREE_VARIANTS branch
// arrangements), a simple crown for the middle distance and one blob far off, each in three leaf stages (full, the
// sparse crown of spring and late autumn, bare branches with their haze of twigs). Unit height; the instance gives the
// tree its size, width, lean, turn, trunk and colours (city-tree-draw.ts). No three.js.
import { seeded, TREE_VARIANTS, type LeafStage } from "../layout/city-tree-plan.ts";
import { TREE_FORMS, type TreeForm, type TreeKind } from "../layout/city-tree-species.ts";
import type { Point3 } from "../../../shared/layout/index.ts";
import { clump, cone, leafPaint, limb, slotPaint, TREE_SLOTS, TreeMesh, type Clump, type Paint } from "./city-tree-parts.ts";

export type TreeLod = "near" | "mid" | "far";
export type DrawnKind = Exclude<TreeKind, "unknown">;

// A ring of clump centres: how many, at what share of the crown's height, how far out (share of its radius), how big.
interface Ring { n: number; y: number; out: number; r: number; ry?: number }
interface Crown { rings: readonly Ring[]; lumps: number; limbs: number }

// Each form's crown, from the fork (y 0) to the top (y 1) of the crown, its radius the form's half width.
const CROWNS: Readonly<Record<TreeForm["form"], Crown>> = {
  vase: { rings: [{ n: 4, y: .38, out: .58, r: .3 }, { n: 5, y: .66, out: .74, r: .31 }, { n: 1, y: .86, out: 0, r: .38, ry: .26 }], lumps: .2, limbs: 4 },
  dome: { rings: [{ n: 5, y: .32, out: .74, r: .33 }, { n: 3, y: .62, out: .44, r: .38 }, { n: 1, y: .84, out: 0, r: .36, ry: .26 }], lumps: .22, limbs: 4 },
  egg: { rings: [{ n: 4, y: .28, out: .6, r: .38 }, { n: 3, y: .56, out: .46, r: .37 }, { n: 1, y: .82, out: 0, r: .3, ry: .4 }], lumps: .14, limbs: 3 },
  round: { rings: [{ n: 4, y: .34, out: .62, r: .4 }, { n: 3, y: .64, out: .48, r: .38 }, { n: 1, y: .86, out: 0, r: .32 }], lumps: .16, limbs: 3 },
  airy: { rings: [{ n: 5, y: .38, out: .72, r: .24 }, { n: 3, y: .68, out: .5, r: .25 }, { n: 1, y: .88, out: 0, r: .22 }], lumps: .3, limbs: 4 },
  small: { rings: [{ n: 4, y: .36, out: .6, r: .42 }, { n: 1, y: .78, out: 0, r: .44, ry: .3 }], lumps: .2, limbs: 3 },
  narrow: { rings: [{ n: 2, y: .3, out: .32, r: .55, ry: .2 }, { n: 2, y: .58, out: .3, r: .5, ry: .2 }, { n: 1, y: .84, out: 0, r: .42, ry: .2 }],
    lumps: .22, limbs: 2 },
  weeping: { rings: [{ n: 6, y: .3, out: .82, r: .24, ry: .42 }, { n: 4, y: .68, out: .46, r: .36 }, { n: 1, y: .88, out: 0, r: .34 }], lumps: .16, limbs: 4 },
  column: { rings: [{ n: 1, y: .14, out: .2, r: .9, ry: .14 }, { n: 1, y: .38, out: .22, r: 1, ry: .15 }, { n: 1, y: .62, out: .2, r: .9, ry: .14 },
    { n: 1, y: .86, out: .1, r: .65, ry: .12 }], lumps: .14, limbs: 1 },
  cone: { rings: [], lumps: 0, limbs: 0 },
  broad: { rings: [{ n: 5, y: .3, out: .8, r: .32, ry: .24 }, { n: 4, y: .58, out: .56, r: .36 }, { n: 2, y: .82, out: .2, r: .34, ry: .24 }],
    lumps: .28, limbs: 5 },
};

/** Where the trunk of a kind's model forks, as a share of its height (the instance stretches the trunk from there). */
export const modelFork = (kind: DrawnKind, variant: number): number => TREE_FORMS[kind].trunk * (.92 + .08 * (variant % TREE_VARIANTS));

const barkPaint = (kind: DrawnKind) => (side: number): Paint =>
  slotPaint((kind === "plane" || kind === "beech") && side % 2 ? TREE_SLOTS.mottle : TREE_SLOTS.bark, .74 + .26 * Math.abs(Math.cos(side * 1.3)));
const twigPaint = (shade: number): Paint => slotPaint(TREE_SLOTS.twig, shade);

// The crown's clumps for a stage: all, every other one shrunk (sparse), or bare twig haze.
function crownClumps(kind: DrawnKind, variant: number, stage: LeafStage, coarse: boolean): Clump[] {
  const form = TREE_FORMS[kind], crown = CROWNS[form.form], fork = modelFork(kind, variant), R = form.width / 2;
  const span = 1 - fork, random = seeded(0x51ed + variant * 977 + kind.length * 131 + form.form.length * 7);
  const out: Clump[] = [];
  crown.rings.forEach((ring, k) => {
    const start = random() * Math.PI * 2;
    for (let i = 0; i < ring.n; i++) {
      const a = start + i * Math.PI * 2 / ring.n + (random() - .5) * .5, reach = R * ring.out * (.88 + random() * .24);
      const r = R * ring.r * (.86 + random() * .28), ry = (ring.ry !== undefined ? ring.ry * span : r * .86) * (.9 + random() * .2);
      const shadeShift = (random() - .5) * .12;
      out.push({ at: [Math.cos(a) * reach, fork + span * (ring.y + (random() - .5) * .06), Math.sin(a) * reach], r, ry, lumps: crown.lumps,
        low: .52 + k * .06 + shadeShift, high: .94 + k * .04 + shadeShift, coarse });
    }
  });
  if (stage === "full") return out;
  if (stage === "sparse") return out.filter((_, i) => i % 2 === 0).map((c) => ({ ...c, r: c.r * .72, ry: c.ry * .72, lumps: c.lumps + .1 }));
  return out.map((c) => ({ ...c, r: c.r * .55, ry: c.ry * .55, low: .82, high: 1, paint: twigPaint, coarse: true }));
}

// A bare crown seen near: each limb splits into three branches toward the edge of its clump, each branch into two twigs,
// so the winter tree reads as a fan of thinning wood rather than as lumps.
function bareBranches(m: TreeMesh, from: Point3, c: Clump, trunkR: number, bark: (side: number) => Paint): void {
  const out = Math.atan2(c.at[2], c.at[0]);
  for (let i = 0; i < 3; i++) {
    const a = out + (i - 1) * .75, reach = c.r * (.75 + .1 * i);
    const tip: Point3 = [c.at[0] + Math.cos(a) * reach, c.at[1] + c.ry * (.25 + .3 * (i % 2)), c.at[2] + Math.sin(a) * reach];
    limb(m, from, tip, trunkR * .32, trunkR * .14, 3, bark);
    for (const turn of [-.45, .45]) {
      const b = a + turn, len = c.r * .55;
      limb(m, tip, [tip[0] + Math.cos(b) * len, tip[1] + c.ry * .45, tip[2] + Math.sin(b) * len], trunkR * .12, trunkR * .05, 3, (side) => twigPaint(.8 + .1 * side));
    }
  }
}

function conifer(m: TreeMesh, kind: DrawnKind, variant: number, lod: TreeLod): void {
  const form = TREE_FORMS[kind], fork = modelFork(kind, variant), R = form.width / 2, tiers = lod === "near" ? 3 : 1;
  const sides = lod === "far" ? 5 : 7, span = 1 - fork;
  for (let i = 0; i < tiers; i++) {
    const y0 = fork + span * i * .26, top = tiers === 1 ? 1 : fork + span * (.42 + i * .29);
    cone(m, 0, 0, y0, top, R * (1 - i * .24), sides, variant + i * .7, leafPaint);
  }
}

function build(kind: DrawnKind, stage: LeafStage, lod: TreeLod, variant: number): Float32Array {
  const m = new TreeMesh(), form = TREE_FORMS[kind], crown = CROWNS[form.form], fork = modelFork(kind, variant);
  const trunkR = (kind === "plane" || kind === "chestnut" || kind === "oak" ? .032 : kind === "poplar" || kind === "birch" ? .02 : .026) / Math.max(.5, form.width);
  const bark = barkPaint(kind);
  if (lod !== "far") {
    const top: Point3 = [0, form.form === "cone" || form.form === "column" ? .9 : fork + (1 - fork) * .25, 0];
    if (kind === "silk-floss") {
      limb(m, [0, 0, 0], [0, fork * .42, 0], trunkR * 1.3, trunkR * 2.1, 6, bark);
      limb(m, [0, fork * .42, 0], [0, fork, 0], trunkR * 2.1, trunkR * .9, 6, bark);
    } else limb(m, [0, 0, 0], [0, fork, 0], trunkR * 1.15, trunkR * .9, lod === "near" ? 6 : 4, bark);
    limb(m, [0, fork, 0], top, trunkR * .9, trunkR * .35, lod === "near" ? 5 : 3, bark);
  }
  if (form.form === "cone") {
    conifer(m, kind, variant, lod);
    return m.result();
  }
  const clumps = crownClumps(kind, variant, stage, lod !== "near");
  // The limbs reach from the fork toward the outer clumps: always near, and in the bare simple crown.
  if (lod === "near" || (lod === "mid" && stage !== "full")) {
    const outer = clumps.filter((c) => Math.hypot(c.at[0], c.at[2]) > .01).slice(0, Math.max(1, crown.limbs + (stage === "bare" ? 3 : 0)));
    for (const c of outer) {
      const end: Point3 = [c.at[0] * .85, c.at[1] - c.ry * .2, c.at[2] * .85];
      limb(m, [0, fork, 0], end, trunkR * .6, trunkR * .22, lod === "near" ? 4 : 3, bark);
      if (lod === "near" && stage === "bare") bareBranches(m, end, c, trunkR, bark);
    }
  }
  const random = seeded(0xa11ce + variant * 31 + kind.length);
  if (lod === "far") {
    const R = form.width / 2, span = 1 - fork, bare = stage === "bare";
    const k = bare ? .62 : stage === "sparse" ? .8 : 1;
    clump(m, { at: [0, fork + span * .52, 0], r: R * .95 * k, ry: span * .52 * k, lumps: .08, low: .58, high: .94, coarse: true,
      ...(bare && { paint: twigPaint }) }, random);
    return m.result();
  }
  if (stage === "bare" && lod === "near") return m.result();
  if (stage === "bare") {
    // A mid-distance bare crown: one soft round haze of twigs over its limbs, not a scatter of hard lumps.
    const R = form.width / 2, span = 1 - fork;
    clump(m, { at: [0, fork + span * .55, 0], r: R * .8, ry: span * .42, lumps: .06, low: .86, high: 1, paint: twigPaint }, random);
    return m.result();
  }
  // The simple crown keeps the biggest clumps only.
  const kept = lod === "near" ? clumps : [...clumps].sort((a, b) => b.r - a.r).slice(0, form.form === "column" ? 3 : 4)
    .map((c) => ({ ...c, r: c.r * 1.22, ry: c.ry * 1.18 }));
  for (const c of kept) clump(m, c, random);
  return m.result();
}

const cache = new Map<string, Float32Array>();

/** A kind's model at a distance and leaf stage, in one of its branch arrangements (near only), built once. */
export function treeModel(kind: DrawnKind, stage: LeafStage, lod: TreeLod, variant: number): Float32Array {
  const key = kind + "/" + stage + "/" + lod + "/" + (lod === "near" ? variant % TREE_VARIANTS : 0);
  let model = cache.get(key);
  if (!model) cache.set(key, (model = build(kind, stage, lod, lod === "near" ? variant % TREE_VARIANTS : 0)));
  return model;
}
