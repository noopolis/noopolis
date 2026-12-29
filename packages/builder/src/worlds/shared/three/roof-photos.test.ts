import { afterEach, describe, expect, it, vi } from "vitest";
import { setQualityChoice } from "../../core/index.ts";
import { roofCoverChunk } from "./roof-cover-chunks.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { ROOF_PHOTO_MODELS } from "./roof-photo-models.ts";
import { RoofPhotoSurface } from "./roof-photos.ts";

function frameAt(city: string, scale: number, x = -140, z = -180): SceneFrame {
  return {
    view: {
      w: 1280,
      h: 720,
      scale,
      ox: 640 - x * scale,
      oy: 360 - z * scale,
      right: [1, 0, 0],
      down: [0, 0, 1],
      front: [0, -1, 0],
    },
    backdrop: { roofPhotos: { city } },
  } as unknown as SceneFrame;
}

function stubStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
}

describe("RoofPhotoSurface", () => {
  afterEach(() => {
    setQualityChoice("auto");
    vi.unstubAllGlobals();
  });

  it("shares few template models batched into one tile geometry and gates roof photos off vertical walls", () => {
    expect(ROOF_PHOTO_MODELS.length).toBeLessThanOrEqual(5);
    for (const model of ROOF_PHOTO_MODELS) {
      expect(model.length).toBeGreaterThan(0);
      expect(model.length % 18).toBe(0);
    }
    expect(roofCoverChunk).toContain("smoothstep(.24,.44,nY)");
    expect(roofCoverChunk).toContain("if(tileW<=.001)return proc;");
    expect(roofCoverChunk).toContain("vec3 roofPhotoShade(");
    expect(roofCoverChunk).toContain("if(cover>3.5){");
    expect(roofCoverChunk).toContain("if(lo>.76&&(hiC-lo)<.14)");
  });

  it("fetches zero bytes and emits zero draws in Default and Pixel looks", () => {
    stubStorage();
    setQualityChoice("high");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("createImageBitmap", vi.fn());
    const shared = { roofPhotoMap: { value: null }, roofPhotoFrame: { value: [0, 0, 1, 1] }, roofPhotoFade: { value: 0 } };
    const surface = new RoofPhotoSurface(shared);
    const renderer = { capabilities: { getMaxAnisotropy: () => 4 }, initTexture: vi.fn() } as never;

    surface.update(frameAt("amsterdam", 20), "current", renderer);
    surface.update(frameAt("amsterdam", 20), "pixel", renderer);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(surface.uniforms.roofPhotoFade.value).toBe(0);
    expect(surface.bodyFade()).toBe(0);
    expect(surface.bodies()).toHaveLength(0);
    surface.dispose();
  });

  it("fetches zero bytes and emits zero draws on phones (low tier or narrow viewport)", () => {
    stubStorage();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("createImageBitmap", vi.fn());
    setQualityChoice("low");
    const shared = { roofPhotoMap: { value: null }, roofPhotoFrame: { value: [0, 0, 1, 1] }, roofPhotoFade: { value: 0 } };
    const surface = new RoofPhotoSurface(shared);
    const renderer = { capabilities: { getMaxAnisotropy: () => 4 }, initTexture: vi.fn() } as never;

    surface.update(frameAt("amsterdam", 20), "detailed", renderer);
    setQualityChoice("high");
    vi.stubGlobal("innerWidth", 390);
    surface.update(frameAt("amsterdam", 20), "detailed", renderer);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(surface.uniforms.roofPhotoFade.value).toBe(0);
    expect(surface.bodies()).toHaveLength(0);
    surface.dispose();
  });

  it("fetches index in Detailed look on desktop, fades by distance, and releases GPU memory when leaving", async () => {
    stubStorage();
    setQualityChoice("high");
    vi.stubGlobal("innerWidth", 1280);
    const closeSpy = vi.fn();
    const indexJson = {
      version: 1,
      unit: 2.4,
      tiles: [{ id: "120800_487600", box: [-225.6, -57.6, -265.6, -97.6], photo: "120800_487600.webp", bodies: "120800_487600.json" }],
    };
    const bodiesJson = {
      version: 1,
      box: [-225.6, -57.6, -265.6, -97.6],
      bodies: [
        [0, 1000, 1000, 1000, 80, 120, 80, 0, 0, 120, 90, 80, 150, 145, 140],
        [1, 1500, 1000, 1000, 120, 20, 120, 0, 0, 210, 210, 215, 65, 85, 110],
        [2, 2000, 1000, 1000, 160, 10, 100, 0, 240, 185, 190, 198, 24, 34, 54],
        [3, 2500, 1000, 1000, 400, 105, 300, 0, 0, 148, 118, 92, 58, 60, 64],
        [4, 3200, 1000, 1000, 140, 110, 120, 0, 0, 148, 152, 156, 70, 72, 76],
        [5, 3800, 1000, 1000, 220, 150, 160, 0, 0, 95, 98, 102, 218, 214, 206],
        [6, 4200, 1150, 1000, 520, 22, 26, 0, 0, 96, 66, 52, 96, 66, 52],
        [7, 4200, 920, 1300, 520, 18, 22, 0, 0, 54, 56, 58, 74, 76, 78],
      ],
    };
    const fetchSpy = vi.fn((url: string) => {
      if (url.endsWith("roof-photos.json")) return Promise.resolve({ ok: true, json: () => Promise.resolve(indexJson) });
      if (url.endsWith(".json")) return Promise.resolve({ ok: true, json: () => Promise.resolve(bodiesJson) });
      return Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob()) });
    });
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("createImageBitmap", vi.fn(() => Promise.resolve({ width: 2048, height: 2048, close: closeSpy })));
    setQualityChoice("high");
    const renderer = { capabilities: { getMaxAnisotropy: () => 4 }, initTexture: vi.fn() } as never;
    const shared = { roofPhotoMap: { value: null }, roofPhotoFrame: { value: [0, 0, 1, 1] }, roofPhotoFade: { value: 0 } };
    const surface = new RoofPhotoSurface(shared);

    // Load index, then photo + bodies when close
    surface.update(frameAt("amsterdam", 20), "detailed", renderer);
    await new Promise((r) => setTimeout(r, 15));
    surface.update(frameAt("amsterdam", 20), "detailed", renderer);
    await new Promise((r) => setTimeout(r, 200));
    surface.update(frameAt("amsterdam", 20), "detailed", renderer);

    expect(surface.uniforms.roofPhotoMap.value).not.toBeNull();
    expect(surface.uniforms.roofPhotoFade.value).toBe(1);
    expect(surface.pending()).toBe(false);
    expect(surface.bodyFade()).toBe(1);
    const drawCalls = surface.bodies();
    expect(drawCalls.length).toBe(1);
    const pos = drawCalls[0]!.getAttribute("position");
    const col = drawCalls[0]!.getAttribute("color");
    expect(pos.count).toBeGreaterThan(300);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getY(i))).toBe(true);
      expect(col.getX(i)).toBeGreaterThanOrEqual(0);
      expect(col.getX(i)).toBeLessThanOrEqual(1.05);
    }

    // Mid-far (400m): photo fades in smoothly, bodies are off
    surface.update(frameAt("amsterdam", 4.0), "detailed", renderer);
    expect(surface.bodyFade()).toBe(0);
    expect(surface.bodies()).toHaveLength(0);

    // Moving far away releases the GPU texture and instanced buffers
    surface.update(frameAt("amsterdam", 20, 400, 400), "detailed", renderer);
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(surface.uniforms.roofPhotoMap.value).toBeNull();
    expect(surface.uniforms.roofPhotoFade.value).toBe(0);
    expect(surface.bodies()).toHaveLength(0);

    // Perspective oblique view (e.g. Westerkerk tower looking across the tile) activates both photo and bodies
    const obliqueFrame = {
      view: {
        w: 1280, h: 866, scale: 1, ox: 640, oy: 433,
        right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0],
        perspective: { eye: [-262.6, 17.5, -67.1], focal: 1514 },
      },
      backdrop: { roofPhotos: { city: "amsterdam" } },
    } as unknown as SceneFrame;
    surface.update(obliqueFrame, "detailed", renderer);
    await new Promise((r) => setTimeout(r, 200));
    surface.update(obliqueFrame, "detailed", renderer);
    expect(surface.uniforms.roofPhotoFade.value).toBe(1);
    expect(surface.bodyFade()).toBe(1);
    expect(surface.bodies().length).toBe(1);

    // 80 m angled owner view likewise submits at most 1 batched body geometry (+1 main, +1 shadow = <= +2 draw calls)
    const angle80Frame = {
      view: {
        w: 1280, h: 720, scale: 1, ox: 640, oy: 360,
        right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0],
        perspective: { eye: [-180.0, 33.6, -142.0], focal: 890 },
      },
      backdrop: { roofPhotos: { city: "amsterdam" } },
    } as unknown as SceneFrame;
    surface.update(angle80Frame, "detailed", renderer);
    expect(surface.bodies().length).toBe(1);
    surface.dispose();
  });
});
