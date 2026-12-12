import { LinearMipmapLinearFilter, RepeatWrapping } from "three";
import { expect, test } from "vitest";
import { streetTexture } from "./street-texture.ts";

test("street detail tiles with filtered mip levels and staggered mortar joints", () => {
  const tile = streetTexture();
  expect(tile.wrapS).toBe(RepeatWrapping);
  expect(tile.wrapT).toBe(RepeatWrapping);
  expect(tile.generateMipmaps).toBe(true);
  expect(tile.minFilter).toBe(LinearMipmapLinearFilter);
  const { data, width } = tile.image;
  if (!(data instanceof Uint8Array)) throw Error("Street texture requires RGBA bytes");
  const mortar = (x: number, y: number) => data[(y * width + x) * 4 + 3]!;
  for (let x = 0; x < width; x += 32) {
    expect(mortar(x, 4)).toBeGreaterThan(0);
    expect(mortar(x + 16, 4)).toBe(0);
    expect(mortar(x, 12)).toBe(0);
    expect(mortar(x + 16, 12)).toBeGreaterThan(0);
    expect(mortar(x + 8, 8)).toBeGreaterThan(0);
  }
  tile.dispose();
});
