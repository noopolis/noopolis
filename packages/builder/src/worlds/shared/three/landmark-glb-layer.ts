// Lazily loaded authored PBR station landmark GLBs with baked Cycles dual Global Illumination
// lightmaps (sky bounce + lamp bounce multiplied by hour of day), live shadowed sun patches from SunShadowPass,
// and soft architectural PMREM floor reflections.
import {
  Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshStandardMaterial, Scene,
  type Material, type Object3D, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from "three";
import {
  applyDualLightmapShader, applySkylightShader, createGiUniforms, makeInteriorEnv, makeSkyEnv, syncGiUniforms,
  type SunShadowUniforms,
} from "./landmark-gi-lightmap.ts";
import { takeEyeDepth } from "./landmark-eye.ts";
import type { LandmarkDressing, LandmarkEnvs } from "./landmark-hbf.ts";
import type { LandmarkShadow } from "./landmark-shadow.ts";
import type { CityUniforms } from "./person-glb-light.ts";
import type { LandmarkGlbDraw, SceneLighting } from "./scene-frame.ts";

export interface LandmarkSource {
  load?(id: string): Promise<Uint8Array | undefined>;
  prepare(scene: Object3D, lights: Scene): Promise<unknown>;
  renderer: WebGLRenderer;
  sunUniforms?: SunShadowUniforms | undefined;
  /** Depth of the eye (eye-depth.ts), as every other shader of the scene takes it. */
  eyeDepth?: { value: number[] };
  /** The light of the city's own shaders, for stone landmarks. */
  cityUniforms?: () => CityUniforms;
}

interface EnvTarget {
  readonly mat: MeshStandardMaterial;
  readonly baseIntensity: number;
  readonly isInterior: boolean;
  readonly isGlass: boolean;
  /** Roof glass only: how far the night has fallen. */
  readonly night?: { value: number } | undefined;
}

interface LoadedLandmark extends LandmarkDressing {
  readonly root: Group;
}

export type LandmarkState = "loading" | "ready" | "failed";
// What became of each file asked for, for the layout that stands in for a model that never comes.
const states = new Map<string, LandmarkState>();

/** Whether a landmark's file is on its way, drawn, or given up on after a second try. */
export const landmarkState = (id: string): LandmarkState => states.get(id) ?? "loading";

/** Records what became of a landmark's file. */
export const noteLandmark = (id: string, state: LandmarkState): void => { states.set(id, state); };

// A file that fails to load is asked for once more. Unused landmarks release after 12 seconds (matching StreetPeople).
const TRIES = 2, IDLE_MS = 12_000;

function syncLights(sky: HemisphereLight, sun: DirectionalLight, lighting: SceneLighting, underground: boolean): void {
  const [gr, gg, gb] = lighting.gain;
  const night = lighting.glow;
  if (underground) {
    sky.color.setRGB(0.68, 0.70, 0.74);
    sky.groundColor.setRGB(0.32, 0.31, 0.30);
    sky.intensity = 0.65;
    sun.position.set(12, 65, -18);
    sun.color.setRGB(0.96, 0.97, 1.0);
    sun.intensity = 0.75;
    return;
  }
  sky.color.setRGB(0.64 * gr + 0.12 * (1 - night), 0.74 * gg + 0.14 * (1 - night), 0.88 * gb + 0.16 * (1 - night));
  sky.groundColor.setRGB(0.34 * gr, 0.33 * gg, 0.32 * gb);
  sky.intensity = 0.85 * (1 - night * 0.60) + 0.22;

  const s = lighting.sun;
  if (s && s.elevation > 0.5) {
    sun.position.set(s.direction[0] * 120, Math.max(18, s.direction[1] * 120), s.direction[2] * 120);
    sun.color.setRGB(s.color[0], s.color[1], s.color[2]);
    sun.intensity = Math.max(0.55, 1.65 * s.exposure);
  } else {
    sun.position.set(40, 80, 60);
    sun.color.setRGB(0.75, 0.82, 0.95);
    sun.intensity = 0.40;
  }
}

/** Takes the lightmaps off the meshes that only carry them, and those out of the scene: compiled with it, they would leave a program behind. */
export function takeLightmaps(scene: Object3D): { readonly sky: Texture | null; readonly lamp: Texture | null; readonly nightLamps: boolean } {
  let sky: Texture | null = null, lamp: Texture | null = null, nightLamps = false;
  const carriers: Mesh[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!(mat instanceof MeshStandardMaterial) || !mat.map) return;
    if (mat.name.includes("__LmSky")) sky = mat.map;
    else if (mat.name.includes("__LmLamp")) { lamp = mat.map; nightLamps = mat.name.includes("__LmLampNight"); }
    else return;
    mat.dispose();
    carriers.push(obj);
  });
  for (const carrier of carriers) { carrier.removeFromParent(); carrier.geometry.dispose(); }
  return { sky, lamp, nightLamps };
}

async function parseLandmarkGlb(bytes: Uint8Array, envs: LandmarkEnvs, eyeDepth: { value: number[] } = { value: [1, 0, 0] }, city: CityUniforms = {}): Promise<LoadedLandmark> {
  const [{ GLTFLoader }, { MeshoptDecoder }, hbf, stone] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
    import("./landmark-hbf.ts"),
    import("./landmark-stone.ts"),
  ]);
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const gltf = await loader.parseAsync(buffer, "");
  const root = new Group();
  root.add(gltf.scene);
  const dressing = stone.isStoneModel(gltf.scene) ? await stone.dressStone(gltf.scene, city) : hbf.isHbfModel(gltf.scene) ? hbf.dressHbf(gltf.scene, envs) : dressStation(gltf.scene, envs);
  if (!dressing.ownLight) for (const mat of dressing.materials) takeEyeDepth(mat, eyeDepth);
  return { ...dressing, root };
}

/** Readies the materials of a loaded station for its light by day and night. */
export function dressStation(scene: Object3D, { sky: skyEnv, interior: interiorEnv, sunUniforms }: Omit<LandmarkEnvs, "renderer">): LandmarkDressing {
  const { sky: lmSkyTex, lamp: lmLampTex, nightLamps } = takeLightmaps(scene);
  const giUniforms = lmSkyTex && lmLampTex ? createGiUniforms(lmSkyTex, lmLampTex, sunUniforms) : null;

  const materials = new Set<Material>();
  const envTargets: EnvTarget[] = [];
  const seenTarget = new Set<MeshStandardMaterial>();
  const shadows: LandmarkShadow[] = [];
  const giApplied = new Set<MeshStandardMaterial>();

  for (const group of scene.children) {
    const isHall = group.name.startsWith("Station_");
    const isInterior = isHall;
    group.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      obj.frustumCulled = false;
      const hasColor = Boolean(obj.geometry.getAttribute("color"));
      const hasUv1 = Boolean(obj.geometry.getAttribute("uv1"));
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      let castsShadow = false;
      for (const mat of list) {
        if (!mat) continue;
        materials.add(mat);
        if (mat instanceof MeshStandardMaterial) {
          const low = mat.name.toLowerCase();
          const isGlass = mat.transparent && low.includes("glass");
          const isHallFloor = low.includes("granitehall");
          const isPortalText = low.includes("portalheader");
          const isEmissive = mat.emissiveIntensity > 0.05 && (mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05);
          if (!isGlass && !isPortalText) castsShadow = true;
          if (isHall && hasUv1 && giUniforms && !isGlass && !isEmissive && !giApplied.has(mat)) {
            giApplied.add(mat);
            applyDualLightmapShader(mat, giUniforms, low.includes("exterior"));
          } else if (hasColor && !isGlass && !isPortalText && !isHall) {
            mat.vertexColors = true;
          }
          if (!seenTarget.has(mat)) {
            seenTarget.add(mat);
            const isDaylightGlass = low.includes("daylightglass");
            const night = isDaylightGlass ? { value: 0 } : undefined;
            if (night) applySkylightShader(mat, night);
            mat.envMap = isInterior && !isGlass ? interiorEnv : skyEnv;
            const baseIntensity = isGlass ? 1.85 : isHallFloor ? 1.34 : low.includes("asphalt") ? 0.52 : low.includes("tile") ? 0.65 : isInterior ? 0.24 : 0.72;
            mat.envMapIntensity = baseIntensity;
            envTargets.push({ mat, baseIntensity, isInterior, isGlass, night });
          }
          if (mat.transparent) {
            mat.depthWrite = mat.opacity > 0.8; // Dense glass is a surface to the exposure pass, not a piece of sky.
            if (!low.includes("oneway")) mat.side = DoubleSide; // A one-way pane shows only from its own side.
          }
          mat.needsUpdate = true;
        }
      }
      if (castsShadow) {
        const proxy = new Mesh(obj.geometry);
        proxy.frustumCulled = false;
        proxy.matrixAutoUpdate = false;
        shadows.push({ source: obj, proxy });
      }
    });
  }
  const sync = (lighting: SceneLighting): void => {
    const night = lighting.glow, envScale = 1.0 - night * 0.62;
    if (giUniforms) syncGiUniforms(giUniforms, lighting, nightLamps);
    for (const item of envTargets) {
      item.mat.envMapIntensity = item.baseIntensity * (item.isGlass ? 1 - night * 0.94 : item.isInterior ? 0.85 + 0.15 * (1 - night) : envScale);
      if (item.night) { item.mat.emissiveIntensity = (1 - night) * 1.4; item.night.value = night; }
    }
  };
  return { materials: [...materials], shadows, sync, textures: giUniforms ? [giUniforms.uLmSky.value, giUniforms.uLmLamp.value] : [] };
}

function disposeLandmark(entry: LoadedLandmark): void {
  const textures = new Set<Texture>(entry.textures);
  entry.root.traverse((obj) => {
    if (obj instanceof Mesh) obj.geometry.dispose();
  });
  for (const { proxy } of entry.shadows) proxy.geometry.dispose();
  for (const mat of entry.materials) {
    if (mat instanceof MeshStandardMaterial) {
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap, mat.aoMap, mat.lightMap]) {
        if (tex) textures.add(tex);
      }
    }
    mat.dispose();
  }
  for (const tex of textures) tex.dispose();
  for (const rt of entry.envs ?? []) rt.dispose();
}

export class LandmarkGlbLayer {
  private readonly loaded = new Map<string, LoadedLandmark | null>();
  private readonly seen = new Map<string, number>();
  private readonly sky = new HemisphereLight(new Color(0xa8c2de), new Color(0x52504c), 0.85);
  private readonly sun = new DirectionalLight(new Color(0xfff6e8), 1.65);
  private readonly source: LandmarkSource;
  private skyEnvRt: WebGLRenderTarget | null = null;
  private interiorEnvRt: WebGLRenderTarget | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  constructor(source: LandmarkSource) {
    this.source = source;
  }

  /** Whether a landmark GLB is loaded and ready to render; triggers lazy fetch on first check. */
  ready(id: string): boolean {
    if (this.loaded.has(id)) return this.loaded.get(id) !== null;
    this.loaded.set(id, null);
    void this.fetch(id);
    return false;
  }

  /** Returns detached shadow proxies positioned in world space so SunShadowPass never reparents scene meshes. */
  shadowObjects(draws: readonly LandmarkGlbDraw[] | undefined): readonly Object3D[] {
    if (!draws?.length) return [];
    const out: Object3D[] = [];
    for (const draw of draws) {
      const entry = this.loaded.get(draw.id);
      if (!entry || draw.hideGroups?.includes("Hbf_Exterior")) continue; // Without its shell only its lowest floor shows.
      entry.root.position.set(draw.at[0], draw.at[1], draw.at[2]);
      entry.root.rotation.set(0, -draw.yaw, 0);
      entry.root.scale.setScalar(draw.scale);
      entry.root.updateMatrixWorld(true);
      for (const { source, proxy } of entry.shadows) {
        proxy.matrix.copy(source.matrixWorld);
        proxy.matrixWorld.copy(source.matrixWorld);
        out.push(proxy);
      }
    }
    return out;
  }

  /**
   * Emits the ready landmark GLBs in the light of the hour. Closed halls (`hall`) come in a call of their own after the
   * vehicles and people. `litByPeople` tells that the lights of the people already stand among the frame's objects.
   */
  emit(target: Object3D[], draws: readonly LandmarkGlbDraw[] | undefined, lighting: SceneLighting, halls: boolean, litByPeople = false, dropIdle = false): void {
    if (!halls) {
      const active = draws?.length ? new Set(draws.map((d) => d.id)) : null;
      for (const [id, entry] of this.loaded) if (entry && !active?.has(id)) entry.away?.();
      this.trackIdle(draws, dropIdle);
    }
    if (!draws?.length) return;
    let drewAny = false, underground = false;
    for (const draw of draws) {
      if ((draw.hall ?? false) !== halls || !this.ready(draw.id)) continue;
      const entry = this.loaded.get(draw.id);
      if (!entry) continue;
      const hide = draw.hideGroups;
      if (hide?.includes("Hbf_Exterior") && !hide.includes("Hbf_Tiefbahnhof")) underground = true;
      if (hide) for (const child of entry.root.children[0]?.children ?? []) child.visible = !hide.includes(child.name);
      entry.sync(lighting, draw.yaw);
      entry.root.position.set(draw.at[0], draw.at[1], draw.at[2]);
      entry.root.rotation.set(0, -draw.yaw, 0);
      entry.root.scale.setScalar(draw.scale);
      entry.root.updateMatrixWorld(true);
      target.push(entry.root);
      drewAny ||= !entry.ownLight;
    }
    if (drewAny && !litByPeople) {
      syncLights(this.sky, this.sun, lighting, underground);
      this.sky.updateMatrixWorld(true);
      this.sun.updateMatrixWorld(true);
      target.push(this.sky, this.sun);
    }
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
    for (const [id, entry] of this.loaded) if (entry) { disposeLandmark(entry); noteLandmark(id, "loading"); }
    this.loaded.clear();
    this.seen.clear();
    this.skyEnvRt?.dispose();
    this.skyEnvRt = null;
    this.interiorEnvRt?.dispose();
    this.interiorEnvRt = null;
    this.sky.dispose();
    this.sun.dispose();
  }

  private trackIdle(draws: readonly LandmarkGlbDraw[] | undefined, dropIdle = false): void {
    if (dropIdle && !draws?.length) {
      clearTimeout(this.idleTimer); this.idleTimer = undefined;
      for (const [id, entry] of this.loaded) if (entry) { disposeLandmark(entry); this.loaded.delete(id); this.seen.delete(id); noteLandmark(id, "loading"); }
      if (!this.loaded.size) { this.skyEnvRt?.dispose(); this.skyEnvRt = null; this.interiorEnvRt?.dispose(); this.interiorEnvRt = null; }
      return;
    }
    const now = performance.now(), active = new Set<string>();
    for (const draw of draws ?? []) { this.seen.set(draw.id, now); active.add(draw.id); }
    let hasInactive = false;
    for (const [id, entry] of this.loaded) if (entry && !active.has(id)) { hasInactive = true; if (!this.seen.has(id)) this.seen.set(id, now); }
    if (!hasInactive) { clearTimeout(this.idleTimer); this.idleTimer = undefined; }
    else this.idleTimer ??= setTimeout(() => this.sweepIdle(), IDLE_MS);
  }

  private sweepIdle(): void {
    this.idleTimer = undefined;
    if (this.disposed) return;
    const now = performance.now();
    let nextWait = Infinity;
    for (const [id, entry] of this.loaded) {
      if (!entry) continue;
      const age = now - (this.seen.get(id) ?? 0);
      if (age >= IDLE_MS - 50) { disposeLandmark(entry); this.loaded.delete(id); this.seen.delete(id); noteLandmark(id, "loading"); }
      else nextWait = Math.min(nextWait, IDLE_MS - age);
    }
    if (!this.loaded.size) {
      this.skyEnvRt?.dispose(); this.skyEnvRt = null;
      this.interiorEnvRt?.dispose(); this.interiorEnvRt = null;
    } else if (Number.isFinite(nextWait)) {
      this.idleTimer = setTimeout(() => this.sweepIdle(), Math.max(100, nextWait));
    }
  }

  private async fetch(id: string): Promise<void> {
    for (let left = TRIES; left > 0 && !this.disposed; left--) if (await this.load(id)) return;
    if (!this.disposed) noteLandmark(id, "failed");
  }

  // Whether nothing more is to be done for the file: it is in, it does not exist, or the view closed.
  private async load(id: string): Promise<boolean> {
    try {
      // Keep the hashed model URLs out of looks that never request an authored landmark.
      const load = this.source.load ?? (await import("#landmark-models")).loadLandmarkFile;
      const bytes = await load(id);
      if (this.disposed) return true;
      if (!bytes) { noteLandmark(id, "failed"); return true; }
      this.skyEnvRt ??= makeSkyEnv(this.source.renderer);
      this.interiorEnvRt ??= makeInteriorEnv(this.source.renderer);
      const { renderer, sunUniforms, eyeDepth, cityUniforms } = this.source;
      const parsed = await parseLandmarkGlb(bytes, { renderer, sky: this.skyEnvRt.texture, interior: this.interiorEnvRt.texture, sunUniforms }, eyeDepth, cityUniforms?.());
      if (this.disposed) {
        disposeLandmark(parsed);
        return true;
      }
      const probe = new Scene();
      probe.add(parsed.root, this.sky, this.sun);
      await this.source.prepare(parsed.root, probe);
      probe.clear();
      if (this.disposed) {
        disposeLandmark(parsed);
        return true;
      }
      this.loaded.set(id, parsed);
      this.seen.set(id, performance.now());
      noteLandmark(id, "ready");
      return true;
    } catch {
      return false;
    }
  }
}
