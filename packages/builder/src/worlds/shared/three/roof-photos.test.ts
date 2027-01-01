import { BufferGeometry, Mesh, Texture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setQualityChoice, setRenderLook } from "../../core/index.ts";
import { standInCanvas } from "../../core/canvas-test-support.ts";
import { CanalSurface } from "./canal-surface.ts";
import { roofCoverChunk } from "./roof-cover-chunks.ts";
import { createRoofPhotoUniforms, ROOF_PHOTO_MODELS, ROOF_PHOTO_SLOTS } from "./roof-photo-models.ts";
import { RoofPhotoSurface } from "./roof-photos.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";

function frameAt(city: string, scale: number, x = -140, z = -180): SceneFrame {
  return {
    view: { w: 1280, h: 720, scale, ox: 640 - x * scale, oy: 360 - z * scale, right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0] },
    backdrop: { tiles: [], released: [], ghosts: null, roofPhotos: { city } },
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

function sixTileFixture() {
  const tiles = [];
  for (let gx = 0; gx < 3; gx++)
    for (let gz = 0; gz < 2; gz++) {
      const id = `t_${gx}_${gz}`, x0 = -300 + gx * 168, z0 = -300 + gz * 168;
      tiles.push({ id, box: [x0 - 12, x0 + 180, z0 - 12, z0 + 180] as const, photo: `${id}.webp`, far: `${id}_far.webp`, bodies: `${id}.json` });
    }
  const bodiesFor = (box: readonly [number, number, number, number]) => ({
    version: 1,
    box,
    bodies: [
      [0, 1000, 1000, 1000, 80, 120, 80, 0, 0, 120, 90, 80, 150, 145, 140],
      [1, 1500, 1000, 1000, 120, 20, 120, 0, 0, 210, 210, 215, 65, 85, 110],
      [2, 2000, 1000, 1000, 160, 12, 100, 0, 0, 185, 190, 198, 24, 34, 54],
      [3, 2500, 1000, 1000, 400, 105, 300, 0, 0, 148, 118, 92, 58, 60, 64],
      [4, 3200, 1000, 1000, 140, 110, 120, 0, 0, 148, 152, 156, 70, 72, 76],
      [5, 3800, 1000, 1000, 220, 150, 160, 0, 0, 95, 98, 102, 218, 214, 206],
      [6, 4200, 1150, 1000, 520, 22, 24, 0, 0, 96, 66, 52, 96, 66, 52],
      [7, 4200, 920, 1300, 520, 18, 20, 0, 0, 54, 56, 58, 74, 76, 78],
    ],
  });
  return { index: { version: 1, unit: 2.4, tiles }, bodiesFor };
}

describe("roof photos", () => {
  afterEach(() => {
    setQualityChoice("auto");
    setRenderLook("detailed");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("wires shader photo lookup, wall gate, night dimming, matte roof guard, and capped body albedos", () => {
    expect(ROOF_PHOTO_MODELS.length).toBeLessThanOrEqual(5);
    for (const model of ROOF_PHOTO_MODELS) {
      expect(model.length).toBeGreaterThan(0);
      expect(model.length % 18).toBe(0);
      for (let i = 1; i < model.length; i += 6) expect(model[i]!).toBeGreaterThanOrEqual(0);
    }
    for (let i = 0; i < ROOF_PHOTO_SLOTS; i++) expect(roofCoverChunk).toContain(`uniform sampler2D roofPhotoMap${i};`);
    for (const clause of [
      "if(nY<=.22)return vec4(0.);", "best.a*=smoothstep(.22,.34,nY);", "photoCol*=mix(1.,.55,clamp(nightGlow,0.,1.));",
      "return mix(proc,photoCol,w);", "return mix(matShaded,baseShaded,w);",
      "bool isClayPhoto=photoCol.r>photoCol.g*1.24&&photoCol.r>photoCol.b*1.38;",
      "float headLap=smoothstep(0.,.17,f);", "float sideGap=smoothstep(0.,.07,u)*(1.-smoothstep(.93,1.,u));",
      "float ribDark=1.-smoothstep(0.,.065,u);", "float lapDark=(1.-smoothstep(0.,lapW,sv))*clamp(.052/lapW,.35,1.);",
      "float gravelW=smoothstep(.39,.48,meanLum);", "float cloudCalm=1.-smoothstep(.018,.072,pxSize);",
      "sampleRoofPhotoFlatMean(p,nY,photoCol)",
    ]) expect(roofCoverChunk).toContain(clause);
    // Photo-textured roofs stay strictly matte with organic fine gravel (no HDR boost, no glossy streaks, no square block grid).
    expect(roofCoverChunk).not.toContain("*4.2*");
    expect(roofCoverChunk).not.toContain("proc/max(base");
    expect(roofCoverChunk).not.toContain("floor(fp*32");
    expect(roofCoverChunk).not.toContain("floor(fp*68");
    expect(sceneFragmentShader).toContain("shaded=roofPhotoShade(shaded,roofMaterialResponse(shaded,ink,lightPoint,N,cover,shadowVis),ink,lightPoint,N.y,cover,shadowVis);");
  });

  it("loads 512 far tiles under 60 MB at 400 m, upgrades at most 2 near tiles with bodies, fades, and frees GPU memory", async () => {
    stubStorage();
    setQualityChoice("high");
    vi.stubGlobal("innerWidth", 1280);
    const { index, bodiesFor } = sixTileFixture();
    const closeSpy = vi.fn(), texDispose = vi.spyOn(Texture.prototype, "dispose"), geoDispose = vi.spyOn(BufferGeometry.prototype, "dispose");
    const requested: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      requested.push(url);
      if (url.endsWith("roof-photos.json")) return Promise.resolve({ ok: true, json: () => Promise.resolve(index) });
      const tile = index.tiles.find((t) => url.endsWith(t.bodies));
      if (tile) return Promise.resolve({ ok: true, json: () => Promise.resolve(bodiesFor(tile.box)) });
      return Promise.resolve({ ok: true, blob: () => Promise.resolve({ isFar: url.includes("_far.webp") }) });
    }));
    vi.stubGlobal("createImageBitmap", vi.fn((blob: { isFar?: boolean }) =>
      Promise.resolve({ width: blob.isFar ? 512 : 2048, height: blob.isFar ? 512 : 2048, close: closeSpy }),
    ));
    const renderer = { capabilities: { getMaxAnisotropy: () => 4 }, initTexture: vi.fn() } as never;
    const surface = new RoofPhotoSurface(createRoofPhotoUniforms<Texture>());

    surface.update(frameAt("amsterdam", 3.5, -50, -130), "detailed", renderer);
    await new Promise((r) => setTimeout(r, 15));
    surface.update(frameAt("amsterdam", 3.5, -50, -130), "detailed", renderer);
    await new Promise((r) => setTimeout(r, 200));
    surface.update(frameAt("amsterdam", 3.5, -50, -130), "detailed", renderer);
    expect(requested.some((u) => u.includes("_far.webp"))).toBe(true);
    expect(requested.some((u) => u.endsWith(".webp") && !u.includes("_far.webp"))).toBe(false);
    expect(surface.uniforms.roofPhotoFades.value[0]).toBeGreaterThan(0.1);
    expect(surface.uniforms.roofPhotoFades.value[0]).toBeLessThan(0.95);
    expect(surface.bodies()).toHaveLength(0);
    expect(surface.vramBytes()).toBeLessThan(12 * 1024 * 1024);

    surface.update(frameAt("amsterdam", 10.0, -50, -130), "detailed", renderer);
    await new Promise((r) => setTimeout(r, 200));
    surface.update(frameAt("amsterdam", 10.0, -50, -130), "detailed", renderer);
    expect(surface.bodyFade()).toBeGreaterThan(0.1);
    expect(surface.bodyFade()).toBeLessThan(0.95);
    expect(surface.bodies().length).toBeGreaterThan(0);
    expect(surface.bodies().length).toBeLessThanOrEqual(2);
    expect(surface.vramBytes()).toBeLessThan(60 * 1024 * 1024);

    surface.update(frameAt("amsterdam", 20.0, -50, -130), "detailed", renderer);
    expect(surface.bodyFade()).toBe(1);
    expect(surface.uniforms.roofPhotoFades.value[0]).toBe(1);
    // All roof body vertex colors stay below blown-white threshold (<= 0.58) so skylights and HVAC never glow white on flat roofs.
    for (const geo of surface.bodies()) {
      const col = geo.getAttribute("color");
      expect(col).toBeDefined();
      for (let i = 0; i < col.count; i++) {
        expect(Math.max(col.getX(i), col.getY(i), col.getZ(i))).toBeLessThanOrEqual(0.58);
      }
    }

    const texBefore = texDispose.mock.calls.length, geoBefore = geoDispose.mock.calls.length;
    surface.update(frameAt("amsterdam", 3.5, -50, -130), "detailed", renderer);
    expect(texDispose.mock.calls.length).toBeGreaterThan(texBefore);
    expect(geoDispose.mock.calls.length).toBeGreaterThan(geoBefore);
    expect(surface.bodies()).toHaveLength(0);
    expect(surface.vramBytes()).toBeLessThan(12 * 1024 * 1024);

    surface.update(frameAt("amsterdam", 20.0, 900, 900), "detailed", renderer);
    expect(closeSpy.mock.calls.length).toBeGreaterThan(0);
    expect(surface.vramBytes()).toBe(0);
    expect(surface.uniforms.roofPhotoMap0.value).toBeNull();
    expect(surface.uniforms.roofPhotoFades.value[0]).toBe(0);
    surface.dispose();
  });

  it("enforces a hard cap of 6 retained textures (<=2 near, <=6 far) and evicts oldest while travelling across 64 tiles", async () => {
    stubStorage();
    setQualityChoice("high");
    vi.stubGlobal("innerWidth", 1440);
    const tiles: { id: string; box: readonly [number, number, number, number]; photo: string; far: string; bodies: string }[] = [];
    for (let gx = 0; gx < 8; gx++)
      for (let gz = 0; gz < 8; gz++) {
        const id = `g_${gx}_${gz}`, x0 = -350 + gx * 165, z0 = -350 + gz * 165;
        tiles.push({ id, box: [x0, x0 + 186, z0, z0 + 186] as const, photo: `${id}.webp`, far: `${id}_far.webp`, bodies: `${id}.json` });
      }
    let open = 0, peakFar = 0, peakNear = 0, peakBytes = 0;
    const evicted: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url.endsWith("roof-photos.json")) return Promise.resolve({ ok: true, json: () => Promise.resolve({ version: 1, unit: 2.4, tiles }) });
      if (url.endsWith(".json")) return Promise.resolve({ ok: true, json: () => Promise.resolve({ version: 1, box: [0, 186, 0, 186], bodies: [[0, 1000, 1000, 1000, 80, 120, 80, 0, 0, 120, 90, 80, 150, 145, 140]] }) });
      const size = url.includes("_far.webp") ? 512 : 2048;
      return Promise.resolve({ ok: true, blob: () => Promise.resolve({ size, id: url }) });
    }));
    vi.stubGlobal("createImageBitmap", vi.fn((b: { size: number; id: string }) => {
      open++;
      return Promise.resolve({ width: b.size, height: b.size, close: () => { open--; evicted.push(b.id); } });
    }));
    const renderer = { capabilities: { getMaxAnisotropy: () => 4 }, initTexture: vi.fn() } as never;
    const surf = new RoofPhotoSurface();
    const tick = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
    // Sweep at 400 m (far only): must NEVER retain >6 textures or >8 MiB
    for (let i = 0; i < 18; i++) {
      const f = frameAt("amsterdam", 4.8, -280 + i * 75, -280 + (i % 3) * 140);
      surf.update(f, "detailed", renderer); await tick();
      surf.update(f, "detailed", renderer); await tick();
      peakFar = Math.max(peakFar, open);
      expect(open).toBeLessThanOrEqual(6);
      expect(surf.vramBytes()).toBeLessThanOrEqual(8.05 * 1024 * 1024);
    }
    expect(evicted.length).toBeGreaterThan(0);
    // Sweep near (scale 12): must NEVER retain >6 textures or >54 MiB
    for (let i = 0; i < 14; i++) {
      const f = frameAt("amsterdam", 12, -260 + i * 90, -240 + (i % 2) * 150);
      surf.update(f, "detailed", renderer); await tick();
      surf.update(f, "detailed", renderer); await tick();
      peakNear = Math.max(peakNear, open);
      peakBytes = Math.max(peakBytes, surf.vramBytes());
      expect(open).toBeLessThanOrEqual(6);
    }
    expect(peakFar).toBeLessThanOrEqual(6);
    expect(peakNear).toBeLessThanOrEqual(6);
    expect(peakBytes).toBeLessThanOrEqual(54 * 1024 * 1024);
    surf.dispose();
    expect(open).toBe(0);
  });

  it("blocks Default/Pixel/phone in both RoofPhotoSurface and CanalSurface, and updates/disposes through CanalSurface", async () => {
    stubStorage();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("createImageBitmap", vi.fn());
    const renderer = { capabilities: { getMaxAnisotropy: () => 4 }, initTexture: vi.fn() } as never;

    setQualityChoice("high"); vi.stubGlobal("innerWidth", 1280);
    const surf = new RoofPhotoSurface(createRoofPhotoUniforms<Texture>());
    surf.update(frameAt("amsterdam", 20), "current", renderer);
    surf.update(frameAt("amsterdam", 20), "pixel", renderer);
    setQualityChoice("low"); surf.update(frameAt("amsterdam", 20), "detailed", renderer);
    setQualityChoice("high"); vi.stubGlobal("innerWidth", 390);
    surf.update(frameAt("amsterdam", 20), "detailed", renderer);
    expect(fetchSpy).not.toHaveBeenCalled();
    surf.dispose();

    const canal = new CanalSurface();
    canal.begin(frameAt("amsterdam", 20), "detailed", { renderer });
    expect(canal.roofPhotos.pending()).toBe(false);
    vi.stubGlobal("innerWidth", 1280); setQualityChoice("low");
    canal.begin(frameAt("amsterdam", 20), "detailed", { renderer });
    expect(canal.roofPhotos.pending()).toBe(false);
    setQualityChoice("high");
    canal.begin(frameAt("amsterdam", 20), "current", { renderer });
    expect(canal.roofPhotos.pending()).toBe(false);
    canal.begin(frameAt("amsterdam", 20), "pixel", { renderer });
    expect(canal.roofPhotos.pending()).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();

    const { index, bodiesFor } = sixTileFixture(), closeSpy = vi.fn();
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (url.endsWith("roof-photos.json")) return Promise.resolve({ ok: true, json: () => Promise.resolve(index) });
      const tile = index.tiles.find((t) => url.endsWith(t.bodies));
      if (tile) return Promise.resolve({ ok: true, json: () => Promise.resolve(bodiesFor(tile.box)) });
      return Promise.resolve({ ok: true, blob: () => Promise.resolve({ isFar: false }) });
    }));
    vi.stubGlobal("createImageBitmap", vi.fn(() => Promise.resolve({ width: 2048, height: 2048, close: closeSpy })));

    canal.begin(frameAt("amsterdam", 20, -210, -210), "detailed", { renderer });
    await new Promise((r) => setTimeout(r, 40));
    canal.begin(frameAt("amsterdam", 20, -210, -210), "detailed", { renderer });
    await new Promise((r) => setTimeout(r, 200));
    canal.begin(frameAt("amsterdam", 20, -210, -210), "detailed", { renderer });
    expect(canal.uniforms.roofPhotoMap0.value).not.toBeNull();
    expect(canal.roofPhotos.bodies().length).toBeGreaterThan(0);

    const texDispose = vi.spyOn(Texture.prototype, "dispose"), geoDispose = vi.spyOn(BufferGeometry.prototype, "dispose");
    canal.dispose();
    expect(closeSpy.mock.calls.length).toBeGreaterThan(0);
    expect(texDispose.mock.calls.length).toBeGreaterThan(0);
    expect(geoDispose.mock.calls.length).toBeGreaterThan(0);
    expect(canal.uniforms.roofPhotoMap0.value).toBeNull();
    expect(canal.roofPhotos.bodies()).toHaveLength(0);
  });

  it("passes renderer to canal.begin, draws roof bodies, and tracks body generation in SceneRenderer shadow casterSig", async () => {
    const drawnGeos: BufferGeometry[] = [];
    const glStub = new Proxy({ getParameter: () => 0, getExtension: () => null }, { get: (t, k) => (k in t ? t[k as keyof typeof t] : () => null) });
    const fakeRenderer = {
      domElement: new EventTarget(),
      sortObjects: false, autoClear: false, shadowMap: { enabled: false },
      capabilities: { isWebGL2: true, getMaxAnisotropy: () => 4, maxTextures: 16 },
      extensions: { has: () => false }, getContext: () => glStub,
      getRenderTarget: () => null, setRenderTarget: () => {}, getClearColor: () => {}, setClearColor: () => {}, getClearAlpha: () => 1,
      getDrawingBufferSize: (v: { set: (x: number, y: number) => void }) => v.set(1280, 720), setDrawingBufferSize: () => {},
      getPixelRatio: () => 1, setPixelRatio: () => {}, setSize: () => {}, setViewport: () => {}, setScissorTest: () => {},
      clear: () => {}, clearDepth: () => {}, initTexture: () => {}, compileAsync: () => Promise.resolve(),
      render: (scene: { children: unknown[] }) => { for (const child of scene.children) if (child instanceof Mesh) drawnGeos.push(child.geometry); },
      dispose: () => {}, forceContextLoss: () => {}, info: { memory: { geometries: 0, textures: 0 }, render: { calls: 0, triangles: 0 } },
    };

    const bodyGeo = new BufferGeometry();
    let gen = 1, passedRenderer: unknown = null;
    const shadowCalls: { casters: readonly { geometry: BufferGeometry }[]; sig: string }[] = [];

    vi.resetModules();
    vi.doMock("./surface.ts", () => ({
      createSurface: () => ({ renderer: fakeRenderer, resize: () => true, memory: () => ({ geometries: 0, textures: 0 }), dispose: () => {} }),
      rgba: () => [0, 0, 0, 1],
    }));
    const { CanalSurface: FreshCanal } = await import("./canal-surface.ts");
    const { SunShadowPass: FreshSun } = await import("./sun-shadow-pass.ts");
    const origBegin = FreshCanal.prototype.begin;
    vi.spyOn(FreshCanal.prototype, "begin").mockImplementation(function (this: CanalSurface, frame, look, opts) {
      passedRenderer = opts?.renderer ?? null;
      vi.spyOn(this.roofPhotos, "bodies").mockReturnValue([bodyGeo]);
      vi.spyOn(this.roofPhotos, "bodyFade").mockReturnValue(1);
      vi.spyOn(this.roofPhotos, "generation", "get").mockImplementation(() => gen);
      return origBegin.call(this, frame, look, opts);
    });
    vi.spyOn(FreshSun.prototype, "render").mockImplementation((_sun, _view, _reach, casters, sig) => { shadowCalls.push({ casters: [...casters], sig }); });
    const { sceneRenderer } = await import("./scene-renderer.ts");
    const sr = sceneRenderer(standInCanvas({ dataset: {} }));
    expect(sr).not.toBeNull();
    const paintFrame = {
      ...frameAt("amsterdam", 20), reach: 200, ratio: 1,
      lighting: { gain: [1, 1, 1], glow: 0, day: 0.5, sun: { direction: [0, 1, 0], color: [1, 1, 1], intensity: 1, elevation: 0.7 } },
      base: null, traffic: [], layers: [], atmosphere: null, districts: null,
    } as unknown as SceneFrame;
    sr!.paint(paintFrame, true);
    gen = 2;
    sr!.paint(paintFrame, true);
    expect(passedRenderer).toBe(fakeRenderer);
    expect(drawnGeos).toContain(bodyGeo);
    expect(shadowCalls[0]!.casters.some((c) => c.geometry === bodyGeo)).toBe(true);
    expect(shadowCalls[0]!.sig).not.toBe(shadowCalls[1]!.sig);
    sr!.dispose();
    bodyGeo.dispose();
    vi.doUnmock("./surface.ts");
  });

  it("gates ROOF_PHOTOS behind a shader define on static exterior roofs only when active", async () => {
    expect(roofCoverChunk).toContain("#ifdef ROOF_PHOTOS");
    const { SceneMaterials } = await import("./scene-material.ts");
    const materials = new SceneMaterials();
    expect(materials.model(false, "solid").defines?.["ROOF_PHOTOS"]).toBeUndefined();
    materials.setRoofPhotos(true);
    const withPhotos = materials.model(false, "solid");
    expect(withPhotos.defines?.["ROOF_PHOTOS"]).toBe(1);
    expect(materials.model(true, "solid").defines?.["ROOF_PHOTOS"]).toBeUndefined();
    expect(materials.model(false, "solid", 1, true).defines?.["ROOF_PHOTOS"]).toBeUndefined();
    expect(materials.model(false, "blend", 0.5).defines?.["ROOF_PHOTOS"]).toBeUndefined();
    materials.setRoofPhotos(false);
    expect(materials.model(false, "solid").defines?.["ROOF_PHOTOS"]).toBeUndefined();
    expect(materials.model(false, "solid")).not.toBe(withPhotos);
    materials.dispose();

    stubStorage();
    const canal = new CanalSurface();
    setQualityChoice("high");
    vi.stubGlobal("innerWidth", 1280);
    expect(canal.roofPhotos.active(frameAt("amsterdam", 20), "detailed")).toBe(true);
    expect(canal.roofPhotos.active(frameAt("amsterdam", 20), "current")).toBe(false);
    expect(canal.roofPhotos.active({ ...frameAt("berlin", 20), backdrop: { tiles: [], released: [], ghosts: null } }, "detailed")).toBe(false);
    setQualityChoice("low");
    expect(canal.roofPhotos.active(frameAt("amsterdam", 20), "detailed")).toBe(false);
    canal.dispose();
  });
});
