import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { TREE_KINDS, TREE_FORMS } from "../layout/city-tree-species.ts";
import { TREE_VARIANTS } from "../layout/city-tree-plan.ts";
import { loadTreeAsset, treeAsset, TREE_CARD } from "../../../shared/three/index.ts";
import { treeModel } from "./city-tree-models.ts";

afterEach(() => pinLook(null));

test("every drawable register kind has distinct branching variants inside the cell budget", async () => {
  for (const kind of TREE_KINDS) {
    if (kind === "unknown") continue;
    await loadTreeAsset(kind);
    const outlines = new Set<string>();
    for (let v = 0; v < TREE_VARIANTS; v++) {
      const mesh = treeAsset(kind, v);
      assert.ok(mesh, kind + "/" + v);
      assert.ok(mesh.parts.includes("wood") && mesh.parts.includes("leaf"));
      const near = treeModel(kind, "full", "near", v);
      assert.equal(near.length, mesh.indices.length * 6);
      const mobile = ["elm", "plane", "linden", "maple", "blossom"].includes(kind);
      assert.ok(near.length <= (mobile ? 11500 : 2800) * 18 && near.length > (mobile ? 5000 : 700) * 18);
      if (mobile) {
        const spray = near.findIndex((value, i) => i % 6 === 5 && value >= 2);
        assert.ok(spray > 0 && near[spray - 1]! > 0 && near[spray - 1]! < 1 && near[spray]! < 3, kind);
      }
      assert.equal(treeModel(kind, "full", "near", v), near);
      let top = 0, reach = 0, low = 0, high = 0, nLow = 0, nHigh = 0;
      for (let i = 0; i < near.length; i += 6) {
        const y = near[i + 1]!, radius = Math.hypot(near[i]!, near[i + 2]!);
        top = Math.max(y, top);
        reach = Math.max(reach, radius);
        if (near[i + 5]! > 0) {
          const shade = Math.max(-near[i + 3]!, -near[i + 4]!);
          if (y < .6) { low += shade; nLow++; }
          if (y > .85) { high += shade; nHigh++; }
        }
      }
      assert.equal(top, 1);
      assert.ok(reach <= TREE_FORMS[kind].width * .53, kind);
      if (nLow && nHigh) assert.ok(high / nHigh > low / nLow, kind);
      outlines.add(mesh.positions.slice(-60).join(","));
      if (!TREE_FORMS[kind].leaves.evergreen) {
        const bare = treeModel(kind, "bare", "near", v), sparse = treeModel(kind, "sparse", "near", v);
        assert.ok(bare.length < sparse.length && sparse.length < near.length);
        for (let i = 3; i < bare.length; i += 6) assert.ok([1, 2, 4].includes(bare[i]!));
      }
    }
    assert.equal(outlines.size, TREE_VARIANTS, kind);
    assert.equal(treeModel(kind, "full", "far", 0), TREE_CARD);
  }
});

test("a street ginkgo has a bole of true thickness, and keeps its crown", async () => {
  await loadTreeAsset("ginkgo");
  const { heightM } = TREE_FORMS.ginkgo;
  for (let v = 0; v < TREE_VARIANTS; v++) {
    pinLook("current");
    const wide = treeModel("ginkgo", "bare", "near", v);
    pinLook("detailed");
    const slim = treeModel("ginkgo", "bare", "near", v);
    const foot = (mesh: Float32Array): number => { let r = 0; for (let i = 0; i < mesh.length; i += 6) if (mesh[i + 1]! > .06 && mesh[i + 1]! < .1) r = Math.max(r, Math.hypot(mesh[i]!, mesh[i + 2]!)); return 2 * r * heightM; };
    assert.ok(foot(wide) > 1.2 * foot(slim) && foot(slim) > .35 && foot(slim) < .55, `${foot(wide)} ${foot(slim)}`);
    const reach = (mesh: Float32Array): number[] => { const most = [0, 0, 0]; for (let i = 0; i < mesh.length; i += 6) if (mesh[i + 1]! > .42) most.forEach((v, a) => { most[a] = Math.max(v, Math.abs(mesh[i + a]!)); }); return most; };
    reach(slim).forEach((v, a) => assert.ok(Math.abs(v - reach(wide)[a]!) < .02, `${reach(slim)} ${reach(wide)}`));
  }
});
