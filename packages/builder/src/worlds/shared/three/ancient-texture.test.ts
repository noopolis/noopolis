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
});
