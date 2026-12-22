// Lazily loaded authored PBR landmark GLBs (e.g. Berlin Hauptbahnhof) drawn directly in SceneRenderer's
// shared depth buffer with dual exterior-sky / interior-hall PMREM reflections, low interior sky bleed,
// baked vertex shade/AO, and per-group cutaway visibility.
import {
  Color, DataTexture, DirectionalLight, DoubleSide, EquirectangularReflectionMapping, Group, HemisphereLight,
  LinearFilter, Mesh, MeshStandardMaterial, PMREMGenerator, Scene, UnsignedByteType,
  type Material, type Object3D, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from "three";
import type { LandmarkGlbDraw, SceneLighting } from "./scene-frame.ts";

export interface LandmarkSource {
  load(id: string): Promise<Uint8Array | undefined>;
  prepare(scene: Object3D, lights: Scene): Promise<unknown>;
  renderer: WebGLRenderer;
}

interface EnvTarget {
  readonly mat: MeshStandardMaterial;
  readonly baseIntensity: number;
  readonly isInterior: boolean;
}

interface LoadedLandmark {
  readonly root: Group;
  readonly materials: readonly Material[];
  readonly envTargets: readonly EnvTarget[];
}

function buildPmrem(renderer: WebGLRenderer, fill: (lat: number, lon: number) => [number, number, number]): WebGLRenderTarget {
  const w = 64, h = 32;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const lat = ((y + 0.5) / h - 0.5) * Math.PI;
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2;
      const [r, g, b] = fill(lat, lon);
      const idx = (y * w + x) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(1, r)) * 255);
      data[idx + 1] = Math.round(Math.max(0, Math.min(1, g)) * 255);
      data[idx + 2] = Math.round(Math.max(0, Math.min(1, b)) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new DataTexture(data, w, h, undefined, UnsignedByteType);
  tex.mapping = EquirectangularReflectionMapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(tex);
  tex.dispose();
  pmrem.dispose();
  return rt;
}

function makeSkyEnv(renderer: WebGLRenderer): WebGLRenderTarget {
  return buildPmrem(renderer, (lat, lon) => {
    if (lat > 0.04) {
      // Crisp high-contrast Berlin blue sky + bright sun specular lobe so dark-teal glass mirrors the sky vividly
      const t = Math.pow(Math.sin(lat), 0.52);
      let r = 0.64 * (1 - t) + 0.14 * t;
      let g = 0.84 * (1 - t) + 0.48 * t;
      let b = 0.98 * (1 - t) + 0.92 * t;
      const sun = Math.max(0, Math.cos(lat - 0.72) * Math.cos(lon - 1.1));
      const lobe = Math.pow(sun, 16) * 1.6;
      r += lobe; g += lobe * 0.96; b += lobe * 0.88;
      return [r, g, b];
    }
    // Dark urban building reflection band near horizon + deep plaza shadow below
    const gnd = Math.min(1, Math.max(0, -lat * 2.4));
    return [0.16 * (1 - gnd) + 0.08 * gnd, 0.20 * (1 - gnd) + 0.09 * gnd, 0.22 * (1 - gnd) + 0.10 * gnd];
  });
}

function makeInteriorEnv(renderer: WebGLRenderer): WebGLRenderTarget {
  return buildPmrem(renderer, (lat, lon) => {
    // Cool dark architectural ceiling + bright cool-white overhead skylight/LED streaks + crisp neutral horizon
    if (lat > 0.30) {
      const strip = Math.abs(Math.sin(lon * 3.0)) > 0.84 ? 0.96 : 0.06;
      return [strip * 0.93, strip * 0.96, strip * 1.0];
    }
    if (lat > -0.18) {
      const sheen = 0.5 + 0.5 * Math.cos(lon * 2.0);
      return [0.16 + 0.14 * sheen, 0.17 + 0.15 * sheen, 0.19 + 0.17 * sheen];
    }
    return [0.05, 0.06, 0.07];
  });
}

function syncLights(sky: HemisphereLight, sun: DirectionalLight, lighting: SceneLighting, underground: boolean): void {
  const [gr, gg, gb] = lighting.gain;
  const night = lighting.glow;
  if (underground) {
    // Deep subterranean hall takes almost zero sky light; illuminated mainly by its emissive LED bands & baked pools.
    sky.color.setRGB(0.42, 0.46, 0.52);
    sky.groundColor.setRGB(0.14, 0.14, 0.15);
    sky.intensity = 0.32;
    sun.position.set(12, 65, -18);
    sun.color.setRGB(0.92, 0.95, 1.0);
    sun.intensity = 0.42;
    return;
  }
  // Controlled sky fill so roofed interior halls stay moody/architectural rather than washed-out white.
  sky.color.setRGB(0.54 * gr + 0.10 * (1 - night), 0.64 * gg + 0.12 * (1 - night), 0.78 * gb + 0.14 * (1 - night));
  sky.groundColor.setRGB(0.18 * gr, 0.17 * gg, 0.16 * gb);
  sky.intensity = 0.58 * (1 - night * 0.62) + 0.18;

  const s = lighting.sun;
  if (s && s.elevation > 0.5) {
    sun.position.set(s.direction[0] * 120, Math.max(18, s.direction[1] * 120), s.direction[2] * 120);
    sun.color.setRGB(s.color[0], s.color[1], s.color[2]);
    sun.intensity = Math.max(0.45, 1.55 * s.exposure);
  } else {
    sun.position.set(40, 80, 60);
    sun.color.setRGB(0.72, 0.80, 0.95);
    sun.intensity = 0.35;
  }
}

async function parseLandmarkGlb(bytes: Uint8Array, skyEnv: Texture, interiorEnv: Texture): Promise<LoadedLandmark> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const gltf = await loader.parseAsync(buffer, "");
  const root = new Group();
  root.add(gltf.scene);

  const materials = new Set<Material>();
  const envTargets: EnvTarget[] = [];
  const seenTarget = new Set<MeshStandardMaterial>();
  for (const group of gltf.scene.children) {
    const isInterior = group.name === "Hbf_MainHall" || group.name === "Hbf_Tiefbahnhof";
    group.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      obj.frustumCulled = false;
      const hasColor = Boolean(obj.geometry.getAttribute("color"));
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of list) {
        if (!mat) continue;
        materials.add(mat);
        if (mat instanceof MeshStandardMaterial) {
          const isGlass = mat.transparent && mat.name.toLowerCase().includes("glass");
          const isHallFloor = mat.name.toLowerCase().includes("granitehall");
          const isPortalText = mat.name.toLowerCase().includes("portalheader");
          if (hasColor && !isGlass && !isPortalText) mat.vertexColors = true;
          if (!seenTarget.has(mat)) {
            seenTarget.add(mat);
            mat.envMap = isInterior && !isGlass ? interiorEnv : skyEnv;
            const baseIntensity = isGlass ? 2.55 : isHallFloor ? 1.55 : isInterior ? 0.62 : 0.72;
            mat.envMapIntensity = baseIntensity;
            envTargets.push({ mat, baseIntensity, isInterior });
          }
          if (mat.transparent) {
            mat.depthWrite = false;
            mat.side = DoubleSide;
          }
          mat.needsUpdate = true;
        }
      }
    });
  }
  return { root, materials: [...materials], envTargets };
}

function disposeLandmark(entry: LoadedLandmark): void {
  const textures = new Set<Texture>();
  entry.root.traverse((obj) => {
    if (obj instanceof Mesh) obj.geometry.dispose();
  });
  for (const mat of entry.materials) {
    if (mat instanceof MeshStandardMaterial) {
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap, mat.emissiveMap, mat.aoMap]) {
        if (tex) textures.add(tex);
      }
    }
    mat.dispose();
  }
  for (const tex of textures) tex.dispose();
}

export class LandmarkGlbLayer {
  private readonly loaded = new Map<string, LoadedLandmark | null>();
  private readonly sky = new HemisphereLight(new Color(0x98b4d2), new Color(0x302e2c), 0.58);
  private readonly sun = new DirectionalLight(new Color(0xfff4e4), 1.55);
  private readonly source: LandmarkSource;
  private skyEnvRt: WebGLRenderTarget | null = null;
  private interiorEnvRt: WebGLRenderTarget | null = null;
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

  /** True while at least one requested landmark GLB is still fetching/compiling. */
  pending(draws: readonly LandmarkGlbDraw[] | undefined): boolean {
    if (!draws?.length) return false;
    for (const draw of draws) {
      if (!this.ready(draw.id)) return true;
    }
    return false;
  }

  /** Emits ready landmark GLBs and their synced lights into the frame's render list. */
  emit(target: Object3D[], draws: readonly LandmarkGlbDraw[] | undefined, lighting: SceneLighting): void {
    if (!draws?.length) return;
    let drewAny = false;
    let underground = false;
    const night = lighting.glow;
    for (const draw of draws) {
      if (!this.ready(draw.id)) continue;
      const entry = this.loaded.get(draw.id);
      if (!entry) continue;
      const hide = draw.hideGroups?.length ? new Set(draw.hideGroups) : null;
      if (hide && hide.has("Hbf_Exterior") && !hide.has("Hbf_Tiefbahnhof")) underground = true;
      for (const child of entry.root.children[0]?.children ?? []) {
        child.visible = !hide || !hide.has(child.name);
      }
      const envScale = 1.0 - night * 0.62;
      for (const item of entry.envTargets) {
        item.mat.envMapIntensity = item.baseIntensity * (item.isInterior ? 1.0 : envScale);
      }
      entry.root.position.set(draw.at[0], draw.at[1], draw.at[2]);
      entry.root.rotation.set(0, -draw.yaw, 0);
      entry.root.scale.setScalar(draw.scale);
      entry.root.updateMatrixWorld(true);
      target.push(entry.root);
      drewAny = true;
    }
    if (drewAny) {
      syncLights(this.sky, this.sun, lighting, underground);
      this.sky.updateMatrixWorld(true);
      this.sun.updateMatrixWorld(true);
      target.push(this.sky, this.sun);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.loaded.values()) if (entry) disposeLandmark(entry);
    this.loaded.clear();
    this.skyEnvRt?.dispose();
    this.skyEnvRt = null;
    this.interiorEnvRt?.dispose();
    this.interiorEnvRt = null;
    this.sky.dispose();
    this.sun.dispose();
  }

  private async fetch(id: string): Promise<void> {
    try {
      const bytes = await this.source.load(id);
      if (!bytes || this.disposed) return;
      this.skyEnvRt ??= makeSkyEnv(this.source.renderer);
      this.interiorEnvRt ??= makeInteriorEnv(this.source.renderer);
      const parsed = await parseLandmarkGlb(bytes, this.skyEnvRt.texture, this.interiorEnvRt.texture);
      if (this.disposed) {
        disposeLandmark(parsed);
        return;
      }
      const probe = new Scene();
      probe.add(parsed.root, this.sky, this.sun);
      await this.source.prepare(parsed.root, probe);
      probe.clear();
      if (this.disposed) {
        disposeLandmark(parsed);
        return;
      }
      this.loaded.set(id, parsed);
    } catch {
      // Offline file or missing asset keeps CitySolids fallback cleanly.
    }
  }
}
