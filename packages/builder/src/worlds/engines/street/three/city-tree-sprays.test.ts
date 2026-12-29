import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { loadTreeAsset } from "../../../shared/three/index.ts";
import { TREE_FORMS } from "../layout/city-tree-species.ts";
import { treeModel } from "./city-tree-models.ts";

afterEach(() => pinLook(null));

const leafArea = (m: Float32Array): number => {
  let sum = 0;
  for (let i = 0; i < m.length; i += 18) {
    if (m[i + 5]! <= 0) continue;
    const [ux, uy, uz] = [m[i + 6]! - m[i]!, m[i + 7]! - m[i + 1]!, m[i + 8]! - m[i + 2]!], [vx, vy, vz] = [m[i + 12]! - m[i]!, m[i + 13]! - m[i + 1]!, m[i + 14]! - m[i + 2]!];
    sum += .5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return sum;
};

test("only the Detailed look turns leaves into sprays, on as many triangles", async () => {
  for (const kind of ["elm", "linden", "plane", "maple", "oak", "chestnut", "ash"] as const) {
    await loadTreeAsset(kind);
    pinLook("current");
    const plain = treeModel(kind, "full", "near", 0), copy = plain.slice();
    pinLook("detailed");
    const sprays = treeModel(kind, "full", "near", 0);
    assert.deepEqual(plain, copy, kind);
    assert.equal(sprays.length, plain.length, kind);
    assert.ok(leafArea(sprays) >= leafArea(plain) - 1e-3 && leafArea(sprays) > 4, `${kind} ${leafArea(plain)} ${leafArea(sprays)}`);
    for (let i = 0; i < sprays.length; i += 6) {
      if (plain[i + 5]! <= 0) { assert.deepEqual(sprays.subarray(i, i + 6), plain.subarray(i, i + 6)); continue; }
      // 2 to 15 leaves a side, and the point lies on its own plane's sixteen.
      const n = Math.floor((sprays[i + 5]! - 2) / 16), u = sprays[i + 4]! % 16, v = sprays[i + 5]! - 2 - 16 * n;
      assert.ok(n >= 2 && n <= 15 && u >= 0 && u <= n && v >= 0 && v <= n, `${kind} ${n} ${u} ${v}`);
      assert.ok(Math.hypot(sprays[i]!, sprays[i + 2]!) < TREE_FORMS[kind].width * .72, kind);
    }
  }
});
