import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { RECESS_FLAG } from "../src/worlds/engines/street/three/city-photo-recess.ts";
import { fillEnds, GLASS_MASK_ALPHA, OPENING_PAINT_ALPHA, stampGlass } from "./city-facades-glass.ts";

type Rgb = readonly [number, number, number];
const W = 256, H = 256, PX = 64;
const WALL: Rgb = [44, 42, 42], FRAME: Rgb = [226, 222, 212], GLASS: Rgb = [78, 76, 70], SHUTTER: Rgb = [140, 44, 42], NAVY: Rgb = [28, 36, 52];

function front(...boxes: readonly (readonly [number, number, number, number, Rgb, number?])[]): Uint8Array {
  const rgba = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) rgba.set([...WALL, 255], i * 4);
  for (const [x0, x1, y0, y1, color, alpha = 255] of boxes)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) rgba.set([...color, alpha], (y * W + x) * 4);
  return rgba;
}
const alphaAt = (rgba: Uint8Array, x: number, y: number): number => rgba[(y * W + x) * 4 + 3]!;

describe("city-facades-glass", () => {
  it("marks the panes of a black house and not its wall, frame, bar or red shutters", () => {
    const rgba = front([20, 60, 60, 160, SHUTTER], [64, 140, 60, 160, FRAME], [70, 100, 66, 154, GLASS], [104, 134, 66, 154, GLASS]);
    // The window found is wide: it holds a shutter and some wall as well.
    stampGlass({ rgba, w: W, h: H, pxPerM: PX }, [[0.2, 2.6, 1.4, 3.2, 0]]);
    assert.equal(alphaAt(rgba, 85, 100), GLASS_MASK_ALPHA);
    assert.equal(alphaAt(rgba, 120, 100), GLASS_MASK_ALPHA);
    for (const [x, y] of [[40, 100], [102, 100], [66, 100], [155, 100], [100, 100]] as const) assert.equal(alphaAt(rgba, x, y), 255);
  });

  it("lights the panes the restoration marked, also bright ones it would not find by itself", () => {
    const rgba = front([64, 140, 60, 160, FRAME], [70, 134, 66, 154, [190, 200, 205]]), glass = new Uint8Array(W * H);
    assert.equal(stampGlass({ rgba: rgba.slice(), w: W, h: H, pxPerM: PX }, []).length, 0);
    for (let y = 66; y < 154; y++) glass.fill(1, y * W + 70, y * W + 134);
    assert.equal(stampGlass({ rgba, w: W, h: H, pxPerM: PX }, [], { glass, boxes: [[64, 139, 60, 159]] }).length, 1);
    assert.equal(alphaAt(rgba, 100, 100), GLASS_MASK_ALPHA);
    assert.equal(alphaAt(rgba, 66, 100), 255);
  });

  it("keeps a painted panel in a cut opening dark and leaves doors alone", () => {
    const rgba = front([60, 130, 60, 160, FRAME], [66, 124, 66, 110, GLASS, 128], [66, 124, 114, 154, NAVY, 128], [180, 220, 100, 240, NAVY, 128]);
    stampGlass({ rgba, w: W, h: H, pxPerM: PX }, [[1.03, 1.94, 1.59, 2.97, RECESS_FLAG], [2.8, 3.45, 0.2, 2.45, 1 | RECESS_FLAG]]);
    assert.equal(alphaAt(rgba, 90, 90), 128);
    assert.equal(alphaAt(rgba, 90, 130), OPENING_PAINT_ALPHA);
    assert.equal(alphaAt(rgba, 200, 170), 128);
  });

  it("closes an opening that was cut beside its window, so no reveal frames plain wall", () => {
    const rgba = front([60, 160, 60, 160, WALL, 128], [80, 160, 60, 160, FRAME, 128], [86, 154, 66, 154, GLASS, 128]);
    assert.equal(stampGlass({ rgba, w: W, h: H, pxPerM: PX }, [[60 / PX, 160 / PX, 96 / PX, 196 / PX, RECESS_FLAG]]).some((win) => win[4] & RECESS_FLAG), false);
    assert.equal(alphaAt(rgba, 65, 100), 255);
    assert.equal(alphaAt(rgba, 100, 100), GLASS_MASK_ALPHA);
  });

  it("keeps an open shutter on the wall and a pane behind ironwork dark", () => {
    const LEAF: Rgb = [96, 94, 90], bars = [80, 95, 110].flatMap((x) => [80, 100, 120].map((y): [number, number, number, number, Rgb] => [x, x + 5, y, y + 5, NAVY]));
    const rgba = front([64, 130, 60, 160, FRAME], [70, 124, 66, 154, GLASS], ...bars, [134, 170, 60, 160, LEAF]);
    stampGlass({ rgba, w: W, h: H, pxPerM: PX }, []);
    for (const [x, y] of [[74, 74], [150, 100]] as const) assert.equal(alphaAt(rgba, x, y), 255);
  });

  it("closes what is cut past the reach of an opening's glass", () => {
    const rgba = front([60, 140, 60, 160, FRAME], [66, 134, 66, 154, GLASS, 128]);
    stampGlass({ rgba, w: W, h: H, pxPerM: PX }, [[66 / PX, 124 / PX, 102 / PX, 190 / PX, RECESS_FLAG]]);
    assert.equal(alphaAt(rgba, 100, 100), 128);
    assert.notEqual(alphaAt(rgba, 131, 100), 128);
  });

  it("fills the empty ends of a photo with its brick, but not the sky beside its gable", () => {
    const KEY: Rgb = [20, 90, 110], rgba = front([0, 20, 0, 256, KEY, 0], [255, 256, 0, 256, KEY, 0], [0, 256, 0, 40, KEY, 0]);
    fillEnds({ rgba, w: W, h: H, pxPerM: PX });
    for (const x of [0, 10, 21, 255]) assert.deepEqual([...rgba.slice((150 * W + x) * 4, (150 * W + x) * 4 + 4)], [...WALL, 255]);
    assert.equal(alphaAt(rgba, 5, 20), 0);
  });
});
