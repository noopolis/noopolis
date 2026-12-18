import { describe, expect, it } from "vitest";
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";
import { ancientTexture } from "./ancient-texture.ts";

describe("ancientTexture", () => {
  it("builds a 256x256 mipmapped repeating linear RGBA data tile with brick mortar contrast", () => {
    const tex = ancientTexture();
    try {
      expect(tex.wrapS).toBe(RepeatWrapping);
      expect(tex.wrapT).toBe(RepeatWrapping);
      expect(tex.magFilter).toBe(LinearFilter);
      expect(tex.minFilter).toBe(LinearMipmapLinearFilter);
      expect(tex.generateMipmaps).toBe(true);
      const data = tex.image.data as Uint8Array;
      expect(data.length).toBe(256 * 256 * 4);
      let mortarPixels = 0, facePixels = 0, minG = 255, maxG = 0;
      for (let i = 0; i < data.length; i += 4) {
        const g = data[i + 1]!;
        const a = data[i + 3]!;
        if (g < minG) minG = g;
        if (g > maxG) maxG = g;
        if (a > 180) mortarPixels++;
        else if (a < 40) facePixels++;
      }
      // Mortar beds occupy a realistic 15-40% share of Roman opus latericium wall area.
      expect(mortarPixels).toBeGreaterThan(256 * 256 * 0.14);
      expect(mortarPixels).toBeLessThan(256 * 256 * 0.45);
      expect(facePixels).toBeGreaterThan(256 * 256 * 0.45);
      // Mottling channel has healthy dynamic range without clipping to flat.
      expect(maxG - minG).toBeGreaterThan(100);
    } finally {
      tex.dispose();
    }
  });

  it("matches the direct hash-noise formula bit for bit and returns independent textures", () => {
    const hash2 = (x: number, y: number): number => {
      let n = Math.imul(x, 0x9e3779b9) ^ Math.imul(y, 0x85ebca6b);
      n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
      return ((n ^ (n >>> 15)) & 65535) / 65535;
    };
    const tileNoise = (x: number, y: number, step: number): number => {
      const i = Math.floor(x / step), j = Math.floor(y / step), cells = 256 / step;
      const u = x / step - i, v = y / step - j;
      const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const row = (k: number): number => hash2(i, k) * (1 - su) + hash2((i + 1) % cells, k) * su;
      return row(j) * (1 - sv) + row((j + 1) % cells) * sv;
    };
    const a = ancientTexture(), b = ancientTexture();
    try {
      expect(a).not.toBe(b);
      const data = a.image.data as Uint8Array;
      for (const [x, y] of [[0, 0], [1, 7], [31, 6], [64, 129], [193, 211], [255, 255]] as const) {
        const grit = hash2(x, y);
        const fleck = tileNoise(x, y, 4), mid = tileNoise(x, y, 16), broad = tileNoise(x, y, 32), fine = tileNoise(x, y, 8);
        const row = y >> 3, shift = ((row & 1) * 16 + Math.floor(hash2(row, 19) * 5)) % 256;
        const across = (x + shift) % 256, dx = (across % 32) + 0.5, dy = (y % 8) + 0.5;
        const edge = Math.min(Math.min(dy, 8 - dy) * 0.85, Math.min(dx, 32 - dx) * 1.15) + 0.48 * (fleck - 0.5) + 0.28 * (grit - 0.5);
        const brickId = hash2(across >> 5, row + 41), kiln = brickId > 0.85 ? 0.76 : 0.86 + 0.28 * brickId;
        const off = (y * 256 + x) * 4;
        expect([data[off], data[off + 1], data[off + 2], data[off + 3]]).toEqual([
          Math.round(255 * (0.62 * grit + 0.38 * fleck)),
          Math.round(255 * (0.50 * broad + 0.30 * mid + 0.20 * fine)),
          Math.round(255 * Math.max(0, Math.min(1, kiln * (0.88 + 0.16 * fleck + 0.08 * grit) + (dy === 6.5 ? 0.08 : 0)))),
          Math.round(255 * Math.max(0, Math.min(1, 1.35 - edge))),
        ]);
      }
    } finally {
      a.dispose();
      b.dispose();
    }
  });
});
