import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { describe, it } from "vitest";
import { loadRestoredPilotFacade } from "./city-facades-pilot.ts";
import type { UnifiedFrontTarget } from "./city-facades-unify.ts";

const PX = 32, W = 4 * PX, H = 9 * PX, FOOT_M = 0.75;
const WALL = [112, 92, 74], PLINTH = [60, 60, 62], STREET = [150, 120, 96];

/** A wall of 7 m on a dark plinth, 0.75 m of street below it, clear sky above it. */
function housePicture(): Buffer {
  const png = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const upM = (H - y - 0.5) / PX - FOOT_M;
    png.data.set(upM < 0 ? [...STREET, 255] : upM < 0.5 ? [...PLINTH, 255] : upM < 7 ? [...WALL, 255] : [...WALL, 0], (y * W + x) * 4);
  }
  return PNG.sync.write(png);
}

describe("city-facades-pilot", () => {
  it("stands the house on the ground and leaves the street of the photo off the wall", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "facade-foot-"));
    try {
      writeFileSync(path.join(dir, "front.png"), housePicture());
      const target = { buildingIndex: 1, widthM: 4, roofM: () => 5, members: [{ isJog: false }] } as unknown as UnifiedFrontTarget;
      const meta = { id: "front", cam: "cam", b: 1, widthM: 4, maxHM: 9, pxW: W, pxH: H, footM: FOOT_M };
      const fac = loadRestoredPilotFacade(target, dir, new Map([[1, meta]]))!.fac;
      const at = (upM: number): number[] => [...fac.rgba.subarray(((H - 1 - Math.round(upM * PX)) * W + W / 2) * 4)].slice(0, 4);
      for (const upM of [0, 0.2, 0.4]) assert.ok(at(upM)[0]! < 80, `plinth at ${upM} m, got ${at(upM)}`);
      assert.ok(at(3)[0]! > 100);
      // The scale stays: the wall still ends 7 m above its foot.
      assert.equal(at(6.9)[3], 255);
      assert.equal(at(7.1)[3], 0);
      assert.equal(fac.gableTopM[16], 7);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
