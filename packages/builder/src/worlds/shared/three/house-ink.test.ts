import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { decodeRgbBase64 } from "./house-colors.ts";
import { houseInkMap, houseInks } from "./house-ink.ts";

for (const city of ["berlin", "amsterdam"]) test(`every wall of ${city} keeps its own colour on a phone, in half the memory`, () => {
  const { wall } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, `../../../../../registry/cities/${city}/house-colors.json`), "utf8")) as { wall: string };
  const rgb = decodeRgbBase64(wall), { inks, own } = houseInks(rgb);
  assert.ok(inks.length < 65536, "a number has two bytes");
  own.forEach((ink, i) => assert.equal(inks[ink], rgb[i * 3]! | rgb[i * 3 + 1]! << 8 | rgb[i * 3 + 2]! << 16));
  const { data } = houseInkMap([0, 1, 0, 1], [], rgb, 2048).image as unknown as { data: Uint8Array };
  assert.ok(data.byteLength < 2048 * 2048 * 4 * .52);
});

test("a house lies on the map where the shader looks for it, and the ground beside it is empty", () => {
  const ring = [[10, 10], [30, 10], [30, 20], [20, 20], [20, 40], [10, 40]] as const;
  const map = houseInkMap([0, 1024, 0, 1024], [{ index: 1, rings: [ring] }], Uint8Array.from([0, 0, 0, 200, 150, 100]), 1024);
  const { data, width, height } = map.image as unknown as { data: Uint8Array; width: number; height: number };
  assert.deepEqual([width, height], [1024, 1025]);
  const spots = new Uint16Array(data.buffer), below = 1024 * 1024;
  const at = (x: number, z: number): number[] => { const ink = spots[z * 1024 + x]!; return ink ? [...data.subarray((below + ink * 2) * 2, (below + ink * 2) * 2 + 3)] : []; };
  assert.deepEqual(at(10, 10), [200, 150, 100]);
  assert.deepEqual(at(29, 19), [200, 150, 100]);
  assert.deepEqual(at(12, 39), [200, 150, 100]);
  for (const [x, z] of [[9, 10], [30, 10], [25, 20], [20, 39], [12, 40]] as const) assert.deepEqual(at(x, z), []);
  assert.equal(spots.subarray(0, below).filter(Boolean).length, 20 * 10 + 10 * 20);
});
