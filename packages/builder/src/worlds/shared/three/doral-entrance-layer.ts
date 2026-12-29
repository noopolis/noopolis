// Lazy-loaded Doral 3D Entrance scene layer for SceneRenderer: streams Meshopt + KTX2 GLBs by distance
// (near/mid/far LODs, desktop 60 FPS + lighter phone tier), matches Cycles lighting with real HDRI IBL,
// AgX tone mapping, soft-edged directional sun shadows, and grounded contact occlusion, and swaps out
// procedural entrance buildings/fountain/trees seamlessly without slowing any other city.
import {
  AgXToneMapping, Camera, DataTexture, Group, HalfFloatType, LinearFilter, Matrix4, Object3D, PCFShadowMap, RGBAFormat, Scene, SRGBColorSpace, Vector3, type WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { AxisView } from "./axis-camera.ts";
import type { SceneLighting } from "./scene-frame.ts";
import { qualityProfile } from "./quality.ts";
import {
  DORAL_DETAIL_ENTRANCE_ID, DORAL_METRE_SCALE, DORAL_ORIGIN_BUILDER, DORAL_PLACEMENTS,
  type DoralLod, type DoralPlacement,
} from "./doral-entrance-placements.ts";
import { DoralLightingRig, syncPbrCamera } from "./doral-entrance-lighting.ts";
import { extractDoralGiCarrier, syncDoralGiUniforms } from "./doral-gi-lightmap.ts";
import { softenLeafEdges } from "./doral-palm-crowns.ts";
import { DoralPartBatches, castLods, type Stand } from "./doral-part-batches.ts";
import { doralPart } from "./doral-part-pieces.ts";
import { DoralSitePalms } from "./doral-site-palms.ts";
import { addLawnBlades, showLawnBlades } from "./doral-lawn-blades.ts";
import { refineDoralPartMaterials, VEHICLE_PART, type DoralMaterialContext } from "./doral-entrance-materials.ts";

interface ManifestPart {
  readonly firstView?: DoralLod;
  readonly lods: Partial<Record<DoralLod, { readonly file: string; readonly bytes: number }>>;
}
interface DoralManifest {
  readonly version: number;
  readonly sky: { readonly dome: string; readonly domeBytes: number; readonly ibl: string; readonly iblBytes: number };
  readonly firstViewBytes: number;
  readonly totalBytes: number;
  readonly parts: Readonly<Record<string, ManifestPart>>;
}

/** The light of the sky, 256 by 128 half floats of red, green and blue. */
async function skyLight(url: string): Promise<DataTexture> {
  const three = new Uint16Array(await (await fetch(url)).arrayBuffer()), four = new Uint16Array(256 * 128 * 4).fill(0x3c00);
  for (let i = 0; i < 256 * 128; i++) four.set(three.subarray(i * 3, i * 3 + 3), i * 4);
  const light = new DataTexture(four, 256, 128, RGBAFormat, HalfFloatType);
  light.magFilter = light.minFilter = LinearFilter;
  light.needsUpdate = true;
  return light;
}

interface PlacementState extends Stand { currentLod: DoralLod | null }

const LOD_RANK: Readonly<Record<DoralLod, number>> = { far: 0, mid: 1, near: 2 };
const HYSTERESIS_M = 4.5;

export class DoralEntranceLayer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly root = new Group();
  private readonly pbrCamera = new Camera();
  private readonly eyeWorld = new Vector3();
  private readonly eyeMetres = new Vector3();
  private readonly isPhone: boolean;
  private readonly rig: DoralLightingRig;
  private readonly ktx2: KTX2Loader;
  private readonly gltf: GLTFLoader;
  private readonly matCtx: DoralMaterialContext;

  private readonly placements: PlacementState[] = [];
  private readonly batches: DoralPartBatches;
  private readonly inFlight = new Set<string>();
  private readonly pendingQueue: { part: string; lod: DoralLod; dist: number }[] = [];
  private readonly replacedBuildings = new Set<number>();
  readonly sitePalms = new DoralSitePalms();

  private manifest: DoralManifest | null = null;
  private baseUrl = "";
  private activeLoads = 0;
  private disposed = false;
  private started = false;
  private readonly loaded = new Set<string>();
  private totalFirstViewParts = 0;
  private bytesFetched = 0;
  private needsRepaint = false;
  private loadingSky = false;

  constructor(renderer: WebGLRenderer, viewportMinPx: number) {
    this.renderer = renderer;
    const tier = qualityProfile().tier;
    this.isPhone = tier !== "high" || viewportMinPx < 600;
    this.rig = new DoralLightingRig(this.isPhone);

    this.root.position.set(DORAL_ORIGIN_BUILDER[0], DORAL_ORIGIN_BUILDER[1], DORAL_ORIGIN_BUILDER[2]);
    this.root.scale.setScalar(DORAL_METRE_SCALE);
    this.scene.add(this.root);
    this.rig.attachTo(this.scene, this.root);
    this.root.add(this.sitePalms.group);

    this.pbrCamera.matrixAutoUpdate = false;
    this.pbrCamera.matrixWorldAutoUpdate = false;

    this.ktx2 = new KTX2Loader().setWorkerLimit(this.isPhone ? 1 : 2).detectSupport(renderer);
    this.gltf = new GLTFLoader();
    this.gltf.setMeshoptDecoder(MeshoptDecoder);
    this.gltf.setKTX2Loader(this.ktx2);

    this.matCtx = {
      sunDir: this.rig.sunDirUniform,
      sunStrength: this.rig.sunStrengthUniform,
      windClock: { value: 0 },
      wet: { value: 0 },
      encodeOffscreen: { value: 0 },
      exposure: { value: 1.02 },
      gi: { skyGain: { value: 1.0 }, lampGain: { value: 1.25 }, plantGain: { value: 0.92 } },
      anisotropy: this.isPhone ? 2 : 8,
      emissives: [],
    };

    for (const spec of DORAL_PLACEMENTS) {
      if (this.isPhone && spec.skipOnPhone) continue;
      const holder = new Object3D();
      holder.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      holder.rotation.set(spec.lean?.[0] ?? 0, spec.rotY, spec.lean?.[1] ?? 0);
      holder.scale.set(spec.scaleXZ ?? spec.scale, spec.scale, spec.scaleXZ ?? spec.scale);
      holder.updateMatrix();
      this.placements.push({ spec, at: new Matrix4().copy(holder.matrix), shown: false, batch: null, currentLod: null });
    }
    this.batches = new DoralPartBatches(this.placements);
    this.root.add(this.batches.group);
  }

  /** Procedural backdrop building IDs (and entrance detail sentinel) currently replaced by loaded 3D GLBs. */
  hiddenIds(): ReadonlySet<number> {
    return this.replacedBuildings;
  }

  /** True once core entrance GLBs have loaded and are drawing. */
  ready(): boolean {
    return this.loaded.size >= Math.max(1, this.totalFirstViewParts);
  }

  /** Diagnostics exposed for verification & load-budget proofs. */
  stats(): { loaded: number; totalFirstView: number; bytesFetched: number; phone: boolean } {
    return { loaded: this.loaded.size, totalFirstView: this.totalFirstViewParts, bytesFetched: this.bytesFetched, phone: this.isPhone };
  }

  pending(): boolean { return this.needsRepaint || this.loadingSky || this.activeLoads > 0; }
  begin(): void { this.needsRepaint = false; }

  /** Draws the deep Miami December photo sky dome behind Builder's scene on perspective views. */
  renderSky(view: AxisView, reach: number, lighting: SceneLighting, openedBuilding?: string | null, wet = 0): void {
    if (this.disposed || !view.perspective || openedBuilding) return;
    if (!this.started) this.start();
    syncPbrCamera(this.pbrCamera, view, reach, this.eyeWorld);
    this.rig.sync(lighting, this.eyeWorld, true, this.matCtx.emissives, wet, this.matCtx.windClock.value);
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    try { this.renderer.render(this.rig.skyScene, this.pbrCamera); } finally { this.renderer.autoClear = prevAutoClear; }
  }

  /** Renders the Doral 3D entrance & Welcome Spot layer into the active framebuffer sharing depth with Builder. */
  render(view: AxisView, reach: number, lighting: SceneLighting, clockSec: number, openedBuilding?: string | null, wet = 0): void {
    if (this.disposed) return;
    if (!this.started) this.start();

    syncPbrCamera(this.pbrCamera, view, reach, this.eyeWorld);
    this.eyeMetres.set(
      (this.eyeWorld.x - DORAL_ORIGIN_BUILDER[0]) / DORAL_METRE_SCALE,
      (this.eyeWorld.y - DORAL_ORIGIN_BUILDER[1]) / DORAL_METRE_SCALE,
      (this.eyeWorld.z - DORAL_ORIGIN_BUILDER[2]) / DORAL_METRE_SCALE,
    );

    // Distance from camera to Lion Fountain center (metres).
    const centerDistM = view.perspective
      ? Math.hypot(this.eyeMetres.x, this.eyeMetres.z)
      : Math.max(15, (view.w / Math.max(view.scale, 0.1)) * 0.45 * 2.4);

    // Hide entrance layer when zoomed far out over the whole city or inspecting an interior cutaway.
    const inRange = centerDistM < 420 && !openedBuilding;
    this.root.visible = inRange;
    if (!inRange) return;

    if (this.manifest) this.updateLods(centerDistM);
    this.matCtx.windClock.value = clockSec;
    this.matCtx.wet.value = Math.max(0, Math.min(1, wet));
    this.rig.sync(lighting, this.eyeWorld, !!view.perspective, this.matCtx.emissives, wet, clockSec);
    showLawnBlades(this.root, this.eyeMetres);
    // Lying flat, these shades are thinner than a pixel or two from eye height a hundred metres away.
    for (const quad of this.rig.contactGroup.children) {
      const far = Math.hypot(this.eyeMetres.x - quad.position.x, this.eyeMetres.z - quad.position.z);
      quad.visible = Math.abs(this.eyeMetres.y) * 6000 > far * far;
    }
    syncDoralGiUniforms(this.matCtx.gi, this.rig.sunStrengthUniform.value, lighting.glow);
    Object.assign(globalThis, { __doralSceneStats: this.stats() });

    // Temporarily enable Three.js soft shadow maps and AgX filmic tone mapping ONLY for this PBR pass!
    const r = this.renderer;
    const prevShadow = r.shadowMap.enabled, prevShadowType = r.shadowMap.type;
    const prevTone = r.toneMapping, prevExp = r.toneMappingExposure;
    const prevAutoClear = r.autoClear, prevSort = r.sortObjects;

    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    const exp = 0.28 + 0.86 * this.rig.sunStrengthUniform.value;
    r.toneMapping = AgXToneMapping;
    r.toneMappingExposure = exp;
    r.autoClear = false;
    r.sortObjects = true;
    // Restore depth write before Three.js WebGLShadowMap clears the shadow depth FBO (opaque/sky passes may leave depthMask false).
    r.state.buffers.depth.setMask(true);
    this.matCtx.encodeOffscreen.value = r.getRenderTarget() !== null ? 1.0 : 0.0;
    this.matCtx.exposure.value = exp;

    try {
      this.batches.shade(r, this.rig.sun, Math.abs(this.eyeMetres.y) * 6000 > this.eyeMetres.x ** 2 + this.eyeMetres.z ** 2);
      this.batches.look(this.pbrCamera); this.sitePalms.look(this.pbrCamera);
      r.render(this.scene, this.pbrCamera);
    } finally {
      Object.assign(r.shadowMap, { enabled: prevShadow, type: prevShadowType, autoUpdate: true });
      r.toneMapping = prevTone;
      r.toneMappingExposure = prevExp;
      r.autoClear = prevAutoClear;
      r.sortObjects = prevSort;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.sitePalms.dispose(); this.rig.dispose();
    this.ktx2.dispose();
    this.batches.dispose();
    this.scene.clear();
  }

  private start(): void {
    this.started = this.loadingSky = true;
    void this.boot().finally(() => { this.loadingSky = false; this.needsRepaint = true; });
  }

  private async boot(): Promise<void> {
    if (typeof globalThis.location === "undefined" || globalThis.location.protocol === "file:") return;
    // Resolve /doral-scene/ relative to site root (works at /, /canvas/, and Vite dev server).
    const originBase = new URL("../doral-scene/", new URL(globalThis.location.pathname.endsWith("/") ? "." : "./", globalThis.location.href));
    const candidates = [
      new URL("/doral-scene/", globalThis.location.origin).href,
      originBase.href,
      new URL("./doral-scene/", globalThis.location.href).href,
    ];
    for (const url of candidates) {
      try {
        const res = await fetch(url + "manifest.json");
        if (!res.ok) continue;
        this.manifest = (await res.json()) as DoralManifest;
        this.baseUrl = url;
        break;
      } catch { /* try the next address */ }
    }
    if (!this.manifest || this.disposed) return;

    this.totalFirstViewParts = Object.entries(this.manifest.parts).filter(([part, p]) => p.firstView && this.placements.some(({ spec }) => spec.part === part)).length;

    this.needsRepaint = true;
    await this.loadSkyAssets(this.manifest.sky);
  }

  private async loadSkyAssets(sky: DoralManifest["sky"]): Promise<void> {
    try {
      const domeTex = await this.ktx2.loadAsync(this.baseUrl + sky.dome);
      if (this.disposed) { domeTex.dispose(); return; }
      this.bytesFetched += sky.domeBytes;
      domeTex.colorSpace = SRGBColorSpace;
      this.rig.setSkyDomeTexture(domeTex);
      this.needsRepaint = true;
      await new Promise((r) => setTimeout(r, 0));
      if (this.disposed) return;
      const iblTex = await skyLight(this.baseUrl + sky.ibl);
      if (this.disposed) { iblTex.dispose(); return; }
      this.bytesFetched += sky.iblBytes;
      await new Promise((r) => setTimeout(r, 0));
      if (this.disposed) { iblTex.dispose(); return; }
      this.rig.setIblTexture(this.renderer, this.scene, iblTex);
      this.needsRepaint = true;
    } catch {
      // Procedural deep Miami sky gradient stays active as clean fallback.
    }
  }

  private distOf(spec: DoralPlacement): number {
    const cx = spec.lodCenter?.[0] ?? spec.pos[0], cz = spec.lodCenter?.[1] ?? spec.pos[2];
    return Math.hypot(this.eyeMetres.x - cx, this.eyeMetres.z - cz);
  }

  private desiredLod(state: PlacementState, centerDistM: number): DoralLod | null {
    const { spec } = state;
    const dist = this.distOf(spec);
    const effective = Math.min(dist, centerDistM + Math.hypot(spec.lodCenter?.[0] ?? spec.pos[0], spec.lodCenter?.[1] ?? spec.pos[2]));
    if (effective > spec.maxDist || (effective > 105 && VEHICLE_PART.test(spec.part))) return null;
    const info = this.manifest?.parts[spec.part];
    if (!info) return null;
    const prev = state.currentLod;
    let want: DoralLod = effective <= spec.nearDist + (prev === "near" ? HYSTERESIS_M : 0) ? "near"
      : effective <= spec.midDist + (prev === "mid" ? HYSTERESIS_M : 0) ? "mid" : "far";
    if (this.isPhone && spec.phoneMaxLod && LOD_RANK[want] > LOD_RANK[spec.phoneMaxLod]) want = spec.phoneMaxLod;
    if (effective > 95 && info.lods.far && spec.part.includes("palm")) return "far";
    if (info.lods[want]) return want;
    if (want === "near") return info.lods.mid ? "mid" : info.lods.far ? "far" : null;
    if (want === "mid") return info.lods.near ? "near" : info.lods.far ? "far" : null;
    return info.lods.mid ? "mid" : info.lods.near ? "near" : null;
  }

  private updateLods(centerDistM: number): void {
    // Complete one small copy of each entrance part before refining any one of them.
    const first = centerDistM < 100 && !this.ready();
    for (const state of this.placements) {
      const { part } = state.spec;
      const want = first ? this.manifest!.parts[part]?.firstView : this.desiredLod(state, centerDistM);
      // The painted horizon ring is for eyes near the ground: from 18 m up the air picture shows the land itself.
      if (!want || (state.spec.key === "horizon" && this.eyeMetres.y > 18)) { this.batches.set(state, state.batch, false); continue; }
      this.batches.set(state, state.batch, true);
      const caster = !first && state.spec.shadowCaster && castLods(state.spec.part).find((lod) => this.manifest!.parts[state.spec.part]!.lods[lod]);
      if (caster) this.enqueue(state.spec.part, caster, 40 + this.distOf(state.spec));
      if (state.currentLod === want) continue;
      const cacheKey = `${state.spec.part}:${want}`;
      if (this.batches.has(cacheKey)) { this.mount(state, want); continue; }
      if (!state.batch) {
        const fallback = (["mid", "far", "near"] as const).find((lod) => this.batches.has(`${state.spec.part}:${lod}`));
        if (fallback) this.mount(state, fallback);
      }
      if (!this.inFlight.has(cacheKey)) this.enqueue(state.spec.part, want, this.distOf(state.spec));
    }
    if (!first) this.sitePalms.sync((part) => this.batches.pieces(`${part}:mid`) ?? void this.enqueue(part, "mid", 30));
    this.pumpQueue();
  }

  private mount(state: PlacementState, lod: DoralLod): void {
    this.batches.set(state, `${state.spec.part}:${lod}`, state.shown);
    state.currentLod = lod;
    if (state.spec.replacesBuildings) {
      for (const bId of state.spec.replacesBuildings) this.replacedBuildings.add(bId);
    }
    if (state.spec.key === "fountain") this.replacedBuildings.add(DORAL_DETAIL_ENTRANCE_ID);
  }

  private enqueue(part: string, lod: DoralLod, dist: number): void {
    const key = `${part}:${lod}`;
    if (this.inFlight.has(key) || this.batches.has(key)) return;
    if (this.pendingQueue.some((q) => q.part === part && q.lod === lod)) return;
    this.pendingQueue.push({ part, lod, dist });
    this.pendingQueue.sort((a, b) => a.dist - b.dist);
  }

  private pumpQueue(): void {
    const maxConcurrent = this.ready() ? 1 : this.isPhone ? 2 : 3;
    while (this.activeLoads < maxConcurrent && this.pendingQueue.length > 0) {
      const next = this.pendingQueue.shift()!;
      const key = `${next.part}:${next.lod}`;
      if (this.inFlight.has(key) || this.batches.has(key)) continue;
      this.inFlight.add(key);
      this.activeLoads++;
      void this.loadPart(next.part, next.lod, key);
    }
  }

  private async loadPart(part: string, lod: DoralLod, key: string): Promise<void> {
    try {
      const entry = this.manifest?.parts[part]?.lods[lod];
      if (!entry || this.disposed) return;
      const gltf = await this.gltf.loadAsync(this.baseUrl + entry.file);
      if (this.disposed) return;
      this.bytesFetched += entry.bytes;
      await new Promise((r) => setTimeout(r, 0));
      if (this.disposed) return;
      const sample = this.placements.find((p) => p.spec.part === part)?.spec;
      const giPair = extractDoralGiCarrier(gltf.scene);
      if (part === "doral-arrival-details" && (lod === "near" || this.isPhone)) addLawnBlades(gltf.scene);
      refineDoralPartMaterials(gltf.scene, part, sample?.shadowCaster ?? true, sample?.shadowReceiver ?? true, this.matCtx, giPair);
      if (/palm/.test(part) && lod !== "far") softenLeafEdges(gltf.scene);
      const drawn = this.batches.add(key, part, doralPart(gltf.scene, VEHICLE_PART.test(part)));
      const prevShadow = this.renderer.shadowMap.enabled;
      const prevType = this.renderer.shadowMap.type;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFShadowMap;
      const compileP = this.renderer.compileAsync(drawn.home, this.pbrCamera, this.scene).catch(() => {});
      this.renderer.shadowMap.enabled = prevShadow;
      this.renderer.shadowMap.type = prevType;
      await compileP;
      if (this.disposed) return;
      drawn.ready();
      if (this.manifest?.parts[part]?.firstView) this.loaded.add(part);
      // It fills empty places only: the next frame gives every other stand the level of its distance.
      for (const state of this.placements) if (state.spec.part === part && !state.batch) this.mount(state, lod);
      this.needsRepaint = true;
    } catch (err) {
      console.warn(`Doral part ${key} did not load:`, err);
    } finally {
      this.inFlight.delete(key);
      this.activeLoads--;
      if (!this.disposed) this.pumpQueue();
    }
  }
}
