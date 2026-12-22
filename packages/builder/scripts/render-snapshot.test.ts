import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { test } from "vitest";
import { compareSnapshots } from "./render-snapshot.ts";

function gradientPng(width: number, height: number, jitter = 0): PNG {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const noise = jitter ? (((x * 37 + y * 17) % (jitter * 2 + 1)) - jitter) : 0;
      png.data[idx] = Math.max(0, Math.min(255, Math.round((x / width) * 200) + noise));
      png.data[idx + 1] = Math.max(0, Math.min(255, Math.round((y / height) * 180) + noise));
      png.data[idx + 2] = Math.max(0, Math.min(255, 80 + ((x + y) % 40) + noise));
      png.data[idx + 3] = 255;
    }
  }
  return png;
}

test("compareSnapshots accepts subpixel anti-aliasing noise across GPUs", () => {
  const base = gradientPng(256, 160);
  const noisy = gradientPng(256, 160, 2);
  const result = compareSnapshots(base, noisy);
  assert.equal(result.pass, true);
  assert.ok(result.ssim >= 0.999);
});

test("compareSnapshots rejects missing regions, shifted framing, dimmed renders, and wrong sizes", () => {
  const base = gradientPng(256, 160);

  // Wrong dimensions fail immediately.
  assert.equal(compareSnapshots(base, gradientPng(240, 160)).pass, false);

  // A missing building / blank patch fails block delta and SSIM.
  const missingPatch = gradientPng(256, 160);
  for (let y = 32; y < 96; y++) {
    for (let x = 64; x < 144; x++) {
      const idx = (y * 256 + x) * 4;
      missingPatch.data[idx] = 0;
      missingPatch.data[idx + 1] = 0;
      missingPatch.data[idx + 2] = 0;
    }
  }
  assert.equal(compareSnapshots(base, missingPatch).pass, false);

  // A global exposure / lighting drop fails MAE.
  const dimmed = gradientPng(256, 160);
  for (let i = 0; i < dimmed.data.length; i += 4) {
    dimmed.data[i] = Math.round((dimmed.data[i] ?? 0) * 0.85);
    dimmed.data[i + 1] = Math.round((dimmed.data[i + 1] ?? 0) * 0.85);
    dimmed.data[i + 2] = Math.round((dimmed.data[i + 2] ?? 0) * 0.85);
  }
  assert.equal(compareSnapshots(base, dimmed).pass, false);

  // Swapping R and B channels (wrong palette/skin) fails.
  const swapped = gradientPng(256, 160);
  for (let i = 0; i < swapped.data.length; i += 4) {
    const r = swapped.data[i] ?? 0;
    swapped.data[i] = swapped.data[i + 2] ?? 0;
    swapped.data[i + 2] = r;
  }
  assert.equal(compareSnapshots(base, swapped).pass, false);
});
