import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  countSkyKeyPixels, neutralizePaleTrim, runHouseMachineCheck, scrubSkyKeyPixels, validateRestoredTexture, verifyOpeningCounts,
} from "./city-facades-quality.ts";

describe("city-facades-quality", () => {
  it("rejects textures with sky-key #4da6ff pixels and scrubs them to zero", () => {
    const w = 16, h = 16;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        if (y < 4) { rgba[o] = 77; rgba[o + 1] = 166; rgba[o + 2] = 255; rgba[o + 3] = 0; }
        else if (y === 4) { rgba[o] = 85; rgba[o + 1] = 160; rgba[o + 2] = 248; rgba[o + 3] = 255; } // sky bleed
        else { rgba[o] = 120; rgba[o + 1] = 95; rgba[o + 2] = 75; rgba[o + 3] = 255; }
      }
    }
    assert.equal(countSkyKeyPixels(rgba), 16);
    assert.equal(validateRestoredTexture(rgba).ok, false);
    scrubSkyKeyPixels(rgba, w, h);
    assert.equal(countSkyKeyPixels(rgba), 0);
    assert.equal(validateRestoredTexture(rgba).ok, true);
  });

  it("rejects green-tinted or yellow-tinted white trim and neutralizes B-R into [-12, +4]", () => {
    const rgba = new Uint8Array(40 * 4);
    for (let i = 0; i < 40; i++) {
      rgba[i * 4] = 210; rgba[i * 4 + 1] = 232; rgba[i * 4 + 2] = 185; rgba[i * 4 + 3] = 255; // green-tinted white trim
    }
    const bad = validateRestoredTexture(rgba);
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e) => e.includes("B-R")));

    neutralizePaleTrim(rgba);
    const fixed = validateRestoredTexture(rgba);
    assert.equal(fixed.ok, true, `expected neutral trim, got ${JSON.stringify(fixed)}`);
    assert.ok(fixed.trim.bMinusR >= -12 && fixed.trim.bMinusR <= 4);
  });

  it("leaves pale brick and sandstone alone on a front with its photo's own colours, and still cleans white paint", () => {
    const rgba = new Uint8Array(40 * 4);
    for (let i = 0; i < 40; i++) rgba.set(i < 20 ? [190, 150, 115, 255] : i < 30 ? [196, 178, 146, 255] : [232, 230, 214, 255], i * 4);
    neutralizePaleTrim(rgba, 0.18);
    assert.deepEqual([...rgba.slice(0, 3)], [190, 150, 115]);
    assert.deepEqual([...rgba.slice(80, 83)], [196, 178, 146]);
    assert.ok(rgba[120]! - rgba[122]! < 10);
  });

  it("rejects restored facades with wrong floor or window counts", () => {
    const raw: [number, number, number, number, number][] = [
      [1, 2, 3.0, 4.8, 0], [3, 4, 3.0, 4.8, 0],
      [1, 2, 6.2, 8.0, 0], [3, 4, 6.2, 8.0, 0],
      [1, 2, 9.4, 11.2, 0], [3, 4, 9.4, 11.2, 0],
    ];
    const good = verifyOpeningCounts(raw, raw);
    assert.equal(good.pass, true);
    const wrongFloors = verifyOpeningCounts(raw, [[1, 2, 3.0, 4.8, 0], [3, 4, 3.0, 4.8, 0]]);
    assert.equal(wrongFloors.pass, false);
  });

  it("enforces full per-house machine check (0 sky, no tree/car, <=1 deg tilt, <=3% width, neutral colour)", () => {
    const w = 64, h = 64;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        const isWin = x >= 20 && x <= 44 && y >= 16 && y <= 44;
        rgba[o] = isWin ? 42 : 112;
        rgba[o + 1] = isWin ? 44 : 92;
        rgba[o + 2] = isWin ? 46 : 74;
        rgba[o + 3] = 255;
      }
    }
    const ok = runHouseMachineCheck(rgba, w, h, 12, 6.0, 6.05, [112, 92, 74]);
    assert.equal(ok.pass, true, `expected pass, got ${JSON.stringify(ok)}`);
    const badW = runHouseMachineCheck(rgba, w, h, 12, 6.0, 6.5, [112, 92, 74]);
    assert.equal(badW.pass, false);
    assert.ok(badW.reasons.some((r) => r.includes("widthErr")));
  });
});
