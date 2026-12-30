import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { decodeRgbBase64 } from "./house-colors.ts";
import { houseInkMap, houseInks } from "./house-ink.ts";

test("255 colours stand for all walls of Berlin, none far from its own", () => {
  const { wall } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../../registry/cities/berlin/house-colors.json"), "utf8")) as { wall: string };
  const rgb = decodeRgbBase64(wall), { inks, own } = houseInks(rgb);
  let off = 0, worst = 0;
  own.forEach((ink, i) => {
    const part = [0, 1, 2].map((k) => Math.abs(rgb[i * 3 + k]! - inks[ink * 3 + k]!));
    if (!(rgb[i * 3]! | rgb[i * 3 + 1]! | rgb[i * 3 + 2]!)) return assert.equal(ink, 0);
    assert.ok(ink > 0);
    off += Math.max(...part);
    worst = Math.max(worst, ...part);
  });
  assert.ok(off / own.length < 4, `${off / own.length} of 255 on average`);
  assert.ok(worst <= 24, `${worst} of 255 at worst`);
});

test("a house lies on the map where the shader looks for it, and the ground beside it is empty", () => {
  const ring = [[10, 10], [30, 10], [30, 20], [20, 20], [20, 40], [10, 40]] as const;
  const map = houseInkMap([0, 1024, 0, 1024], [{ index: 1, rings: [ring] }], Uint8Array.from([0, 0, 0, 200, 150, 100]), 1024);
  const { data, width, height } = map.image as unknown as { data: Uint8Array; width: number; height: number };
  assert.deepEqual([width, height], [1024, 1025]);
  const at = (x: number, z: number): number[] => { const ink = data[z * 1024 + x]!; return ink ? [...data.subarray(1024 * 1024 + ink * 3, 1024 * 1024 + ink * 3 + 3)] : []; };
  assert.deepEqual(at(10, 10), [200, 150, 100]);
  assert.deepEqual(at(29, 19), [200, 150, 100]);
  assert.deepEqual(at(12, 39), [200, 150, 100]);
  for (const [x, z] of [[9, 10], [30, 10], [25, 20], [20, 39], [12, 40]] as const) assert.deepEqual(at(x, z), []);
  assert.equal(data.subarray(0, 1024 * 1024).filter(Boolean).length, 20 * 10 + 10 * 20);
});
