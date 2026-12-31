import { describe, expect, it } from "vitest";
import { freeOf } from "./colosseum-watch.ts";

describe("the free part of the canvas", () => {
  it("lies beside the sheet on a wide screen", () => {
    expect(freeOf([{ x: 10, y: 60, w: 340, h: 40 }, { x: 990, y: 60, w: 420, h: 540 }, { x: 200, y: 730, w: 1200, h: 60 }], 1440, 850)).toEqual([0, 100, 990, 730]);
  });
  it("lies over the sheet on a phone", () => {
    expect(freeOf([{ x: 5, y: 5, w: 200, h: 50 }, { x: 5, y: 180, w: 380, h: 500 }], 390, 740)).toEqual([0, 55, 390, 180]);
  });
});
