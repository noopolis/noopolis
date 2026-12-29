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

test("only the Detailed look turns leaves into sprays, on fewer triangles", async () => {
  for (const kind of ["elm", "linden", "plane", "maple", "oak", "chestnut", "ash"] as const) {
    await loadTreeAsset(kind);
    pinLook("current");
    const plain = treeModel(kind, "full", "near", 0), copy = plain.slice();
    pinLook("detailed");
    const sprays = treeModel(kind, "full", "near", 0);
    assert.deepEqual(plain, copy, kind);
    assert.ok(sprays.length < plain.length && sprays.length > plain.length * .7, `${kind} ${plain.length} ${sprays.length}`);
    assert.ok(leafArea(sprays) >= leafArea(plain) * .75 && leafArea(sprays) > 3, `${kind} ${leafArea(plain)} ${leafArea(sprays)}`);
    // The wood comes first. It keeps its paint and only comes closer to its axis (the bole, city-tree-models.ts).
    const wood = (m: Float32Array): number[] => { const at: number[] = []; for (let i = 0; i < m.length; i += 6) if (m[i + 5]! <= 0) at.push(i); return at; }, trunk = wood(plain);
    assert.deepEqual(wood(sprays), trunk.map((_, k) => k * 6), kind);
    trunk.forEach((i, k) => { assert.equal(sprays[k * 6 + 1], plain[i + 1]); assert.deepEqual(sprays.subarray(k * 6 + 3, k * 6 + 6), plain.subarray(i + 3, i + 6)); });
    for (let i = trunk.length * 6; i < sprays.length; i += 6) {
      // 2 to 15 leaves a side, and the point lies on its own plane's sixteen.
      const n = Math.floor((sprays[i + 5]! - 2) / 16), u = sprays[i + 4]! % 16, v = sprays[i + 5]! - 2 - 16 * n;
      assert.ok(n >= 2 && n <= 15 && u >= 0 && u <= n && v >= 0 && v <= n, `${kind} ${n} ${u} ${v}`);
      assert.ok(Math.hypot(sprays[i]!, sprays[i + 2]!) < TREE_FORMS[kind].width * .72, kind);
    }
  }
});
