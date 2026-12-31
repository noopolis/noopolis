import assert from "node:assert/strict";
import { test } from "vitest";
import type { TileStats } from "../three/index.ts";
import { mergeUploadTileStats } from "./scene-painter.ts";

const baseStats = (extra: Partial<TileStats> = {}): TileStats => ({
  resident: 9,
  vertices: 1024,
  pending: 1,
  built: 9,
  slowest: 2,
  ...extra,
});

test("mixed async backdrop work and synchronous renderer upload clears asyncOnly", () => {
  const mixed = mergeUploadTileStats(baseStats({ pending: 1, asyncOnly: true }), true, false);
  assert.deepEqual(mixed, { ...baseStats({ pending: 2 }), asyncOnly: false });
});

test("synchronous backdrop work and async renderer upload stays non-asyncOnly", () => {
  const mixed = mergeUploadTileStats(baseStats({ pending: 1, asyncOnly: false }), true, true);
  assert.deepEqual(mixed, { ...baseStats({ pending: 2 }), asyncOnly: false });
});

test("async-only backdrop and async-only renderer upload keep asyncOnly true", () => {
  assert.equal(mergeUploadTileStats(baseStats({ pending: 1, asyncOnly: true }), true, true)?.asyncOnly, true);
  assert.equal(mergeUploadTileStats(baseStats({ pending: 0 }), true, true)?.asyncOnly, true);
  assert.equal(mergeUploadTileStats(baseStats({ pending: 0 }), true, false)?.asyncOnly, false);
});

test("idle renderer leaves backdrop stats unchanged", () => {
  const stats = baseStats({ pending: 1, asyncOnly: true });
  assert.equal(mergeUploadTileStats(stats, false, false), stats);
  assert.equal(mergeUploadTileStats(null, true, true), null);
});
