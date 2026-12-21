import assert from "node:assert/strict";
import { test } from "vitest";
import { checkSkin, SKIN_SWAP_SHARDS, skinSwapBatches, skinSwapPairs } from "./skinswap-test-support.ts";

test("changing a small city's skin leaves its compiled simulation unchanged", () => {
  const sample = skinSwapPairs().find(pair => pair.ref === "skin/city");
  assert.ok(sample);
  checkSkin(sample.ref, sample.skin, new Map());
});

test("each project and skin pair runs exactly once with fewer baseline compiles", () => {
  const pairs = skinSwapPairs();
  const batches = skinSwapBatches(pairs);
  assert.equal(batches.length, SKIN_SWAP_SHARDS);
  assert.ok(batches.every(batch => batch.length > 0));
  const keys = (items: typeof pairs) => items.map(({ ref, skin }) => ref + ":" + skin).sort();
  assert.deepEqual(keys(batches.flat()), keys(pairs));
  const before = new Set(pairs.map(({ ref }, i) => i % SKIN_SWAP_SHARDS + ":" + ref)).size;
  const after = batches.reduce((n, batch) => n + new Set(batch.map(pair => pair.ref)).size, 0);
  assert.ok(after < before, "the matrix must reuse more project baselines");
});
