import { readFileSync } from "node:fs";
import { CompressedArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBA_BPTC_Format, type WebGLRenderer } from "three";
import { describe, expect, it, vi } from "vitest";
import { packPaintingMode, paintingFloats, paintingFragmentShader } from "./painting-shader.ts";
import { PaintingSurfaces, paintingMaterial } from "./painting-surfaces.ts";

const loader = vi.hoisted(() => ({ loadAsync: vi.fn(), dispose: vi.fn() }));
vi.mock("three/examples/jsm/loaders/KTX2Loader.js", () => ({
  KTX2Loader: class {
    setWorkerLimit(): this { return this; }
    detectSupport(): typeof loader { return loader; }
  },
}));

function mockRenderer(): WebGLRenderer {
  const extensions: WebGLRenderer["extensions"] = { has: vi.fn(() => false), init: vi.fn(), get: vi.fn() };
  const capabilities = { getMaxAnisotropy: () => 8 } as WebGLRenderer["capabilities"];
  return { extensions, capabilities } as WebGLRenderer;
}

describe("ancient paintings KTX2 atlas and lazy GPU surface manager", () => {
  it("ships ancient-paintings.ktx2 as a compact 24-layer 256x256 mipmapped array under 400 KB", () => {
    const bytes = readFileSync(new URL("./ancient-paintings.ktx2", import.meta.url));
    expect(bytes.byteLength).toBeLessThan(400 * 1024);
    expect(bytes.toString("ascii", 1, 7)).toBe("KTX 20");
    expect(bytes.readUInt32LE(12)).toBe(0); // VK_FORMAT_UNDEFINED (Basis supercompressed)
    expect(bytes.readUInt32LE(20)).toBe(256); // width
    expect(bytes.readUInt32LE(24)).toBe(256); // height
    expect(bytes.readUInt32LE(32)).toBe(24); // layerCount
    expect(bytes.readUInt32LE(40)).toBe(9); // levelCount (256..1 mip chain)
  });

  it("packs shader mode flags and creates opaque and decal materials with polygon offset", () => {
    expect(paintingFloats).toBe(12);
    expect(packPaintingMode(false, false, false, false)).toBe(0);
    expect(packPaintingMode(true, false, false, false)).toBe(1);
    expect(packPaintingMode(false, true, true, false)).toBe(6);
    expect(packPaintingMode(true, true, true, true)).toBe(15);

    const opaque = paintingMaterial(false, {});
    const decal = paintingMaterial(true, {});
    expect(opaque.polygonOffset).toBe(true);
    expect(opaque.depthWrite).toBe(true);
    expect(decal.polygonOffset).toBe(true);
    expect(decal.depthWrite).toBe(false);
    opaque.dispose();
    decal.dispose();
  });

  it("loads the KTX2 array lazily only when ensured and disposes cleanly with zero leaks", async () => {
    const surfaces = new PaintingSurfaces();
    expect(surfaces.pending()).toBe(false);
    expect(loader.loadAsync).not.toHaveBeenCalled();

    const fakeAtlas = new CompressedArrayTexture([], 256, 256, 24, RGBA_BPTC_Format);
    const disposeSpy = vi.spyOn(fakeAtlas, "dispose");
    loader.loadAsync.mockResolvedValueOnce(fakeAtlas);

    surfaces.ensure(mockRenderer(), {
      key: "pompeii:1",
      inscriptions: [{ text: "C. CUSPIUM PANSAM AED. O.V.F.", kind: "programmata", paint: "red_ochre_dipinto" }],
    });
    expect(surfaces.pending()).toBe(true);
    await vi.waitFor(() => expect(surfaces.pending()).toBe(false));

    expect(surfaces.uniforms.paintingArt.value).toBe(fakeAtlas);
    expect(surfaces.uniforms.paintingArtReady.value).toBe(1);
    expect(surfaces.uniforms.paintingTextReady.value).toBe(1);
    expect(fakeAtlas.wrapS).toBe(RepeatWrapping);
    expect(fakeAtlas.wrapT).toBe(RepeatWrapping);
    expect(fakeAtlas.magFilter).toBe(LinearFilter);
    expect(fakeAtlas.minFilter).toBe(LinearMipmapLinearFilter);
    expect(fakeAtlas.anisotropy).toBe(4);
    expect(loader.dispose).toHaveBeenCalledOnce();

    surfaces.dispose();
    expect(disposeSpy).toHaveBeenCalledOnce();
    expect(surfaces.uniforms.paintingArt.value).toBeNull();
    expect(surfaces.uniforms.paintingText.value).toBeNull();
    expect(surfaces.uniforms.paintingArtReady.value).toBe(0);
    expect(surfaces.uniforms.paintingTextReady.value).toBe(0);
  });

  it("emits paintTilePaintings after frame.base so opaque base places never overwrite alpha-blended decals", () => {
    const rendererSrc = readFileSync(new URL("./scene-renderer.ts", import.meta.url), "utf8");
    const baseDrawIdx = rendererSrc.indexOf("if (frame.base) layer(frame.base, true);");
    const paintCallIdx = rendererSrc.indexOf("paintTilePaintings(renderer, frame.backdrop");
    expect(baseDrawIdx).toBeGreaterThan(-1);
    expect(paintCallIdx).toBeGreaterThan(baseDrawIdx);
  });

  it("lights paintings with scene sunShade, lightMap lamps, or roomLight without self-lit night floors", () => {
    expect(paintingFragmentShader).toContain("sunShade(albedo,N,false,shadowVis)");
    expect(paintingFragmentShader).toContain("lampLight(lightAt(vPoint))");
    expect(paintingFragmentShader).toContain("roomLight(vPoint,N)");
    expect(paintingFragmentShader).not.toContain("paintingIndoorLight");
  });

  it("paints election notices onto feathered whitewash with wall-tooth blending rather than opaque rectangular placards", () => {
    const atlasSrc = readFileSync(new URL("./ancient-inscriptions-atlas.ts", import.meta.url), "utf8");
    expect(atlasSrc).toContain("createRadialGradient");
    expect(atlasSrc).not.toContain("ctx.fillRect(");
    expect(atlasSrc).not.toContain("ctx.strokeRect(");
    expect(paintingFragmentShader).toContain("float wallTooth=");
  });
});
