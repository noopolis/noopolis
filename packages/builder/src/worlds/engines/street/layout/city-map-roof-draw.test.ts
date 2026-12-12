import { expect, test } from "vitest";
import { drawRoofModel } from "./city-map-roof-draw.ts";
import type { RoofPiece } from "./city-map-roof-model.ts";
import type { Point2 } from "./street-path-types.ts";

const strip = (left: number, right: number): Point2[] => [[left, 0], [right, 0], [right, 3], [left, 3]];
const roof = (h: number, region?: Point2[]): RoofPiece => ({ planes: [{ h, x: 0, z: 0, gx: 0, gz: 0 }], ...(region && { region }) });

function drawn(pieces: RoofPiece[]) {
  const heights = new Set<number>();
  drawRoofModel({ base: 2, pieces }, [strip(0, 4)], 0, {
    slope(a) { heights.add(a[1]); },
    side() {},
  });
  return [...heights].sort();
}

test("a roof remains visible between two raised wings even when every corner is under a wing", () => {
  const wings = [roof(6, strip(0, 1)), roof(7, strip(3, 4))];
  expect(drawn(wings)).toEqual([2, 6, 7]);
  expect(drawn([...wings, roof(4)])).toEqual([4, 6, 7]);
});

test("one higher piece can hide an entire lower roof", () => {
  expect(drawn([roof(4), roof(5, strip(0, 4))])).toEqual([5]);
});
