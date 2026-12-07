import assert from "node:assert/strict";
import { test } from "vitest";
import type { AxisView } from "./axis-camera.ts";
import { PIXEL_SIZE, PIXEL_SIZE_MID, pixelSizeForScale, snapPixelView } from "./pixel-post.ts";

const baseView = (ox: number, oy: number): AxisView => ({
  right: [1, 0, 0],
  down: [0, -0.7, 0.7],
  front: [0, 0.7, 0.7],
  scale: 18,
  ox,
  oy,
  w: 1280,
  h: 800,
});

test("snapPixelView pads by one logical pixel per edge and keeps residual error within half a pixel", () => {
  for (const offset of [-11.3, -1.7, 0, 0.4, 1.49, 1.51, 2.9, 143.2]) {
    const snapped = snapPixelView(baseView(640 + offset, 400 - offset), PIXEL_SIZE);
    assert.equal(snapped.lowW, Math.ceil(1280 / PIXEL_SIZE) + 2);
    assert.equal(snapped.lowH, Math.ceil(800 / PIXEL_SIZE) + 2);
    assert.equal(snapped.view.w, snapped.lowW * PIXEL_SIZE);
    assert.equal(snapped.view.h, snapped.lowH * PIXEL_SIZE);
    assert.ok(Math.abs(snapped.errX) <= PIXEL_SIZE / 2 + 1e-9);
    assert.ok(Math.abs(snapped.errY) <= PIXEL_SIZE / 2 + 1e-9);
    assert.ok(snapped.ditherOriginX >= 0 && snapped.ditherOriginX < 4);
    assert.ok(snapped.ditherOriginY >= 0 && snapped.ditherOriginY < 4);
  }
});

test("snapPixelView locks world coordinates and Bayer phase to the texel grid across panning", () => {
  const worldX = 12.37;
  const a = snapPixelView(baseView(500.2, 300.8), PIXEL_SIZE);
  const b = snapPixelView(baseView(500.2 + 0.9, 300.8 - 0.6), PIXEL_SIZE);
  // Small pan inside the same snapped origin projects the world point to the exact same low-res texel position.
  const projA = (a.view.ox + worldX * a.view.scale) / PIXEL_SIZE;
  const projB = (b.view.ox + worldX * b.view.scale) / PIXEL_SIZE;
  assert.equal(projA, projB);

  // Larger pan shifts the low-res projection and dither origin by the same integer texel delta.
  const c = snapPixelView(baseView(500.2 + PIXEL_SIZE * 5 + 0.3, 300.8 - PIXEL_SIZE * 3 - 0.2), PIXEL_SIZE);
  const projC = (c.view.ox + worldX * c.view.scale) / PIXEL_SIZE;
  const delta = projC - projA;
  assert.equal(delta, Math.round(delta));
  assert.equal(((c.ditherOriginX - a.ditherOriginX) % 4 + 4) % 4, ((Math.round(delta) % 4) + 4) % 4);
});

test("pixelSizeForScale keeps wide and mid zooms legible at 2px and switches to 3px close up", () => {
  assert.equal(pixelSizeForScale(4), PIXEL_SIZE_MID);
  assert.equal(pixelSizeForScale(10), PIXEL_SIZE_MID);
  assert.equal(pixelSizeForScale(13), PIXEL_SIZE);
  assert.equal(pixelSizeForScale(24), PIXEL_SIZE);
  const mid = snapPixelView({ ...baseView(640, 400), scale: 9 });
  assert.equal(mid.pixelSize, PIXEL_SIZE_MID);
  const close = snapPixelView({ ...baseView(640, 400), scale: 18 });
  assert.equal(close.pixelSize, PIXEL_SIZE);
});
