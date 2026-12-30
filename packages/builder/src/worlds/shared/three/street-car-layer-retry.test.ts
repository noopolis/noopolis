import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { BufferGeometry } from "three";
import { LAYER_RETRY_MS } from "../../core/index.ts";
import { eyeCamera } from "../layout/index.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.doUnmock("./street-car-models.ts");
  vi.resetModules();
});

test("StreetCarLayer asks again after a failed model load instead of staying empty forever", async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  let calls = 0;
  vi.doMock("./street-car-models.ts", () => ({
    loadCarModel: async () => {
      calls++;
      if (calls === 1) throw new TypeError("Failed to fetch dynamically imported module");
      return { body: new BufferGeometry(), glass: null };
    },
  }));
  const { StreetCarLayer } = await import("./street-car-layer.ts");
  const layer = new StreetCarLayer();
  const lighting = { gain: [1, 1, 1], glow: 0 } as const;
  const view = eyeCamera([0, 2, 0], Math.PI, 0, 70, 1200, 800);
  const cars: StreetCarPlacement[] = [{ id: "hatch-compact-b", at: [0, 0, 12], yaw: 0, paintHex: 0x334455, scale: 1 / 2.4 }];

  try {
    // First frame triggers the load, which fails.
    assert.equal(layer.emit([{ tile: { cars } }] as never, view, lighting, []), 0);
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(calls, 1);

    // Immediately after failure, cooldown keeps it from looping every frame.
    assert.equal(layer.emit([{ tile: { cars } }] as never, view, lighting, []), 0);
    assert.equal(calls, 1);

    // After the retry pause, the layer asks again and draws the car.
    await vi.advanceTimersByTimeAsync(LAYER_RETRY_MS + 10);
    assert.equal(layer.emit([{ tile: { cars } }] as never, view, lighting, []), 0);
    await vi.advanceTimersByTimeAsync(0);
    assert.equal(calls, 2);
    assert.equal(layer.emit([{ tile: { cars } }] as never, view, lighting, []), 1);
  } finally {
    layer.dispose();
  }
});
