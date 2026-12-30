import assert from "node:assert/strict";
import { afterEach, describe, test, vi } from "vitest";
import { BufferGeometry } from "three";
import { clearRetryPause } from "../../core/index.ts";
import { eyeCamera } from "../layout/index.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";

const lighting = { gain: [1, 1, 1], glow: 0 } as const;
const cars: StreetCarPlacement[] = [{ id: "hatch-compact-b", at: [0, 0, 12], yaw: 0, paintHex: 0x334455, scale: 1 / 2.4, plain: true }];

describe.sequential("StreetCarLayer growing retry pause", () => {
  afterEach(() => {
    clearRetryPause();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.doUnmock("./street-car-models.ts");
    vi.resetModules();
  });

  test("a permanently failing file is asked at most 8 times in 10 minutes", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    let calls = 0;
    vi.doMock("./street-car-models.ts", () => ({
      loadCarModel: async () => {
        calls++;
        throw new TypeError("Failed to fetch dynamically imported module");
      },
    }));
    const { StreetCarLayer } = await import("./street-car-layer.ts");
    const layer = new StreetCarLayer();
    const view = eyeCamera([0, 2, 0], Math.PI, 0, 70, 1200, 800);

    try {
      for (let s = 0; s <= 600; s++) {
        assert.equal(layer.emit([{ tile: { cars } }] as never, view, lighting, []), 0);
        await vi.advanceTimersByTimeAsync(1_000);
      }
      assert.ok(calls >= 2 && calls <= 8, `expected 2..8 calls in 10 min, got ${calls}`);
    } finally {
      layer.dispose();
    }
  });

  test("a file that comes back after 8 s is drawn after at most 10 s more", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    let calls = 0, healthy = false;
    vi.doMock("./street-car-models.ts", () => ({
      loadCarModel: async () => {
        calls++;
        if (!healthy) throw new TypeError("Failed to fetch dynamically imported module");
        return { body: new BufferGeometry(), glass: null };
      },
    }));
    const { StreetCarLayer } = await import("./street-car-layer.ts");
    const layer = new StreetCarLayer();
    const view = eyeCamera([0, 2, 0], Math.PI, 0, 70, 1200, 800);

    try {
      let drawn = 0, recoveredAt = -1;
      for (let s = 0; s <= 18; s++) {
        if (s === 8) healthy = true;
        drawn = layer.emit([{ tile: { cars } }] as never, view, lighting, []);
        if (drawn === 1 && recoveredAt < 0) { recoveredAt = s; break; }
        await vi.advanceTimersByTimeAsync(1_000);
      }
      assert.equal(drawn, 1, "car should draw after file comes back");
      assert.ok(recoveredAt >= 8 && recoveredAt <= 18, `recovered at ${recoveredAt}s (expected <= 18s)`);
      assert.ok(calls >= 2 && calls <= 4, `expected 2..4 calls, got ${calls}`);
    } finally {
      layer.dispose();
    }
  });
});
