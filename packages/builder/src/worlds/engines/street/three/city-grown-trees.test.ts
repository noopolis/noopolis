import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { grownTree, loadGrownTrees, TREE_CARD } from "../../../shared/three/index.ts";
import { TREE_VARIANTS } from "../layout/city-tree-plan.ts";
import { TREE_FORMS } from "../layout/city-tree-species.ts";
import { grownHeight, GROWN_KINDS, grownModel, twigsOf } from "./city-grown-trees.ts";
import { treeModel, type DrawnKind, type TreeLod } from "./city-tree-models.ts";

afterEach(() => pinLook(null));

const leaves = (m: Float32Array): number[] => { const at: number[] = []; for (let i = 0; i < m.length; i += 36) if (m[i + 5]! >= 512 && m[i + 5]! < 1024) at.push(i); return at; };

test("the grown trees of the Detailed look keep their size, their thickness and their cover at every step", async () => {
  pinLook("detailed");
  for (const kind of Object.keys(GROWN_KINDS) as DrawnKind[]) {
    const { of, flowers } = GROWN_KINDS[kind]!;
    if (!of) assert.equal(treeModel(kind, "full", "close", 0), TREE_CARD, "a card until the file is in");
    await loadGrownTrees(of ?? kind);
    const shapes = new Set<string>(), { heightM, width, trunk } = TREE_FORMS[kind];
    for (let v = 0; v < TREE_VARIANTS; v++) {
      const model = (lod: TreeLod, stage: "full" | "sparse" | "bare" = "full"): Float32Array => treeModel(kind, stage, lod, v);
      const close = model("close"), near = model("near");
      assert.equal(model("close"), close);
      assert.ok(close.length <= 12000 * 18 && near.length < 4700 * 18, `${kind} ${close.length / 18} ${near.length / 18}`);
      const cover = (m: Float32Array): number => leaves(m).reduce((sum, i) => sum + Math.hypot(m[i + 6]! - m[i]!, m[i + 7]! - m[i + 1]!, m[i + 8]! - m[i + 2]!) * Math.hypot(m[i + 12]! - m[i + 6]!, m[i + 13]! - m[i + 7]!, m[i + 14]! - m[i + 8]!), 0);
      assert.ok(Math.abs(cover(near) / cover(close) - 1) < .15, `${cover(near)} ${cover(close)}`);
      for (const mesh of [close, near]) {
        let top = 0, reach = 0, west = 1, east = -1, bark = 0;
        for (let i = 0; i < mesh.length; i += 6) {
          const y = mesh[i + 1]!, r = Math.hypot(mesh[i]!, mesh[i + 2]!), wood = mesh[i + 5]! >= 1024;
          assert.ok(mesh.subarray(i, i + 6).every(Number.isFinite) && mesh[i + 5]! >= 512);
          top = Math.max(top, y); reach = Math.max(reach, r); bark += +wood;
          if (wood && y > .06 && y < .15) { west = Math.min(west, mesh[i]!); east = Math.max(east, mesh[i]!); }
          assert.ok(wood || y > trunk * .45, `${kind}: no leaf near the ground, ${y}`);
        }
        assert.ok(top > .95 && top < 1.06 && reach > width * .42 && reach < width * (of ? .78 : .68), `${kind} ${top} ${reach}`);
        assert.ok(bark && (east - west) * heightM > (heightM > 13 ? .4 : heightM * .02) && (east - west) * heightM < .8, `${(east - west) * heightM}`);
      }
      assert.ok(leaves(model("close", "sparse")).length < leaves(close).length * .6);
      const twigs = model("close", "bare");
      assert.ok(leaves(twigs).every(i => Math.floor((twigs[i + 5]! - 512) / 2) === 1), "winter shows bare twigs");
      if (flowers !== undefined) {
        const bloom = treeModel(kind, "sparse", "close", v, true);
        assert.ok(leaves(bloom).every(i => bloom[i + 5]! >= 768 && Math.floor((bloom[i + 5]! - 768) / 2) === flowers), "April shows flowers");
      }
      shapes.add(close.slice(0, 600).join());
    }
    assert.equal(shapes.size, TREE_VARIANTS);
  }
});

// What a picture of trees/grown/foliage.ktx2 shows, in metres (blender/crowns_grow.py).
const SHOWN: Readonly<Record<number, number>> = { 0: .64, 4: .62, 7: 1.4, 13: 1.35, 15: .64, 17: .85, 20: 1.3, 21: 1.2, 22: 1.3, 23: .9 };

test("a leaf keeps its size in metres on a young tree and on an old one", async () => {
  for (const [kind, look] of Object.entries(GROWN_KINDS)) {
    await loadGrownTrees(look.of ?? kind);
    const tree = grownTree(look.of ?? kind, 0)!;
    let area = 0;
    for (let i = 9; i < tree.twigs.length; i += 11) area += tree.twigs[i]! ** 2;
    for (const metres of [4, 6, 9, 12, 15, 20, 24].filter(m => m < 14 || TREE_FORMS[kind as DrawnKind].heightM > 9)) for (const close of [true, false]) {
      const built = grownHeight(metres), model = grownModel(tree, kind, "full", close, false, built), at = leaves(model);
      const long = at.map(i => Math.hypot(model[i + 12]! - model[i + 6]!, model[i + 13]! - model[i + 7]!, model[i + 14]! - model[i + 8]!));
      const size = at.map((i, k) => long[k]! * metres / SHOWN[Math.floor((model[i + 5]! - 512) / 2)]!).sort((a, b) => a - b)[at.length >> 1]!;
      // A tall beech has no twigs left for it.
      if (look.bough && metres < 14) assert.ok(long.reduce((sum, l) => sum + l * l, 0) / area > 1.2, `${kind} ${metres} m: a dense crown`);
      // The leaf of a maple is the plane's at three quarters, a cherry's is longer than the elm's.
      const real = kind === "maple" ? .75 : kind === "cherry" || kind === "blossom" ? 1.44 : 1, most = close ? 1.45 : 2.5;
      assert.ok(size / real > .68 && size / real < most, `${kind} ${metres} m ${close}: ${size / real}`);
    }
  }
});

test("April wears its own small leaves", () => {
  const { picture, count } = twigsOf(GROWN_KINDS.elm!, { share: 1, bough: false, thinnest: 0, sides: [14, 6, 3] }, "young", 13.5, 4, 2050);
  assert.equal(picture, 23);
  assert.ok(count > 500);
});
