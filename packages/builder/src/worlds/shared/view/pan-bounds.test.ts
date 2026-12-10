import { describe, expect, it } from "vitest";
import { keepPanOver, panBackInside } from "./pan-bounds.ts";

// A flat top-down camera: one world unit is one pixel, shifted by the pan.
const camera = (pan: { x: number; y: number }) => ({
  w: 200, h: 100,
  project: (p: readonly number[]) => ({ x: (p[0] ?? 0) + pan.x, y: (p[2] ?? 0) + pan.y }),
});
const area: [number, number, number, number] = [0, 200, 0, 100];

describe("dragging stays over the area the view may show", () => {
  it("leaves a pan that keeps the middle of the view over the area", () => {
    expect(panBackInside(camera({ x: 60, y: -30 }), area)).toEqual({ x: 0, y: 0 });
  });

  it("pulls a pan that dragged the area off the middle back to its edge", () => {
    const pan = { x: 400, y: -300 };
    const view = keepPanOver(area, pan, () => camera(pan));
    expect(pan).toEqual({ x: 100, y: -50 });
    expect(panBackInside(view, area)).toEqual({ x: 0, y: 0 });
  });

  it("lets a camera flight move freely", () => {
    const pan = { x: 400, y: 0 };
    keepPanOver(area, pan, () => camera(pan), true);
    expect(pan).toEqual({ x: 400, y: 0 });
  });
});
