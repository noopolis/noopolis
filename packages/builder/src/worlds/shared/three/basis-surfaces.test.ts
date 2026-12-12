import { readFileSync } from "node:fs";
import { CompressedTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type WebGLRenderer } from "three";
import { expect, it, vi } from "vitest";
import { ModelSurfaces } from "./model-surfaces.ts";

const loader = vi.hoisted(() => ({ loadAsync: vi.fn(), dispose: vi.fn() }));
vi.mock("three/examples/jsm/loaders/KTX2Loader.js", () => ({
  KTX2Loader: class {
    setWorkerLimit(): this { return this; }
    detectSupport(): typeof loader { return loader; }
  },
}));

function testRenderer(has: (name: string) => boolean = () => false): WebGLRenderer {
  const extensions: WebGLRenderer["extensions"] = { has, init: vi.fn(), get: vi.fn() };
  return { extensions } as WebGLRenderer;
}

it.each([["surface", 256, 128, 1, 0], ["radiance", 128, 64, 8, 0], ["albedo", 256, 256, 9, 6], ["normal", 256, 256, 9, 6], ["trees/crowns", 128, 128, 8, 182]] as const)(
  "ships %s as linear UASTC with all authored levels", (file, width, height, levels, layers) => {
    const bytes = readFileSync(new URL("./" + file + ".ktx2", import.meta.url));
    expect(bytes.toString("ascii", 1, 7)).toBe("KTX 20");
    expect(bytes.readUInt32LE(12)).toBe(0);
    expect(bytes.readUInt32LE(20)).toBe(width);
    expect(bytes.readUInt32LE(24)).toBe(height);
    expect(bytes.readUInt32LE(32)).toBe(layers);
    expect(bytes.readUInt32LE(40)).toBe(levels);
    const descriptor = bytes.readUInt32LE(48);
    expect(bytes[descriptor + 12]).toBe(166);
    expect(bytes[descriptor + 14]).toBe(1);
  });

it("loads maps only on demand and retains the authored radiance filtering", async () => {
  const has = vi.fn(() => false), surfaces = new ModelSurfaces();
  const atlas = new CompressedTexture([], 4, 4), radiance = new CompressedTexture([], 4, 4);
  loader.loadAsync.mockResolvedValueOnce(atlas).mockResolvedValueOnce(radiance);
  expect(loader.loadAsync).not.toHaveBeenCalled();
  const warming = surfaces.warm(testRenderer(has));
  // Shader linking starts immediately after warm returns the promise.
  expect(has).toHaveBeenCalledWith("WEBGL_compressed_texture_astc");
  expect(has).toHaveBeenCalledWith("WEBGL_compressed_texture_etc");
  expect(loader.loadAsync).not.toHaveBeenCalled();
  await warming;
  surfaces.prepare(false);
  expect(surfaces.uniforms.surfaceAtlas.value).toBe(atlas);
  expect(atlas.minFilter).toBe(LinearFilter);
  expect(surfaces.uniforms.radianceMap.value).toBe(radiance);
  expect(radiance.minFilter).toBe(LinearMipmapLinearFilter);
  expect(radiance.wrapS).toBe(RepeatWrapping);
  expect(loader.dispose).toHaveBeenCalledOnce();
  surfaces.dispose();
});

it("releases a partial load and still draws from the procedural fallback", async () => {
  const surfaces = new ModelSurfaces(), atlas = new CompressedTexture([], 4, 4);
  const release = vi.spyOn(atlas, "dispose");
  loader.loadAsync.mockResolvedValueOnce(atlas).mockRejectedValueOnce(new Error("worker unavailable"));
  await surfaces.warm(testRenderer());
  expect(release).toHaveBeenCalledOnce();
  surfaces.prepare(false);
  expect(surfaces.uniforms.surfaceAtlas.value).toHaveProperty("isDataTexture", true);
  expect(surfaces.uniforms.radianceMap.value?.mipmaps).toHaveLength(8);
  surfaces.dispose();
});
