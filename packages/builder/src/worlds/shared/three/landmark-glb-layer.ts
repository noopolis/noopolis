// Lazily loaded authored PBR landmark GLBs (e.g. Berlin Hauptbahnhof) drawn directly in SceneRenderer's
// shared depth buffer with real sky PMREM reflections, synced sun/sky lighting and per-group cutaway visibility.
// Models load only when requested near the camera and fall back cleanly to CitySolids until ready.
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

interface LoadedLandmark {
  readonly root: Group;
  readonly materials: readonly Material[];
  readonly envTargets: readonly MeshStandardMaterial[];
}

function makeSkyEnv(renderer: WebGLRenderer): WebGLRenderTarget {
  const w = 64, h = 32;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h; // 0 = bottom, 1 = zenith
    const lat = (v - 0.5) * Math.PI;
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2;
      let r: number, g: number, b: number;
      if (lat > 0) {
        const t = Math.pow(Math.sin(lat), 0.55);
        // Clear Berlin midday sky gradient + warm sun lobe
        r = 0.72 * (1 - t) + 0.24 * t;
        g = 0.84 * (1 - t) + 0.52 * t;
        b = 0.96 * (1 - t) + 0.88 * t;
        const sun = Math.max(0, Math.cos(lat - 0.75) * Math.cos(lon - 1.1));
        const lobe = Math.pow(sun, 18) * 1.4;
        r = Math.min(1, r + lobe);
        g = Math.min(1, g + lobe * 0.95);
        b = Math.min(1, b + lobe * 0.85);
      } else {
        const gnd = Math.min(1, -lat * 2.2);
        r = 0.52 * (1 - gnd) + 0.26 * gnd;
        g = 0.54 * (1 - gnd) + 0.27 * gnd;
        b = 0.56 * (1 - gnd) + 0.29 * gnd;
      }
      const idx = (y * w + x) * 4;
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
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

function syncLights(sky: HemisphereLight, sun: DirectionalLight, lighting: SceneLighting): void {
  const [gr, gg, gb] = lighting.gain;
  const night = lighting.glow;
  sky.color.setRGB(0.68 * gr + 0.14 * (1 - night), 0.78 * gg + 0.16 * (1 - night), 0.92 * gb + 0.18 * (1 - night));
  sky.groundColor.setRGB(0.46 * gr, 0.44 * gg, 0.41 * gb);
  sky.intensity = 1.45 * (1 - night * 0.62) + 0.45;

  const s = lighting.sun;
  if (s && s.elevation > 0.5) {
    sun.position.set(s.direction[0] * 120, Math.max(12, s.direction[1] * 120), s.direction[2] * 120);
    sun.color.setRGB(s.color[0], s.color[1], s.color[2]);
    sun.intensity = Math.max(0.5, 2.3 * s.exposure);
  } else {
    sun.position.set(40, 80, 60);
    sun.color.setRGB(0.75, 0.82, 0.95);
    sun.intensity = 0.45;
  }
}

async function parseLandmarkGlb(bytes: Uint8Array, envMap: Texture): Promise<LoadedLandmark> {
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
  const envTargets: MeshStandardMaterial[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    obj.frustumCulled = false;
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) {
      if (!mat) continue;
      materials.add(mat);
      if (mat instanceof MeshStandardMaterial) {
        mat.envMap = envMap;
        mat.envMapIntensity = mat.transparent ? 1.55 : 0.95;
        if (mat.transparent) {
          mat.depthWrite = false;
          mat.side = DoubleSide;
        }
        mat.needsUpdate = true;
        envTargets.push(mat);
      }
    }
  });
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
  private readonly sky = new HemisphereLight(new Color(0xd8e8f8), new Color(0x7c7870), 1.6);
  private readonly sun = new DirectionalLight(new Color(0xfff6e8), 2.2);
  private readonly source: LandmarkSource;
  private envRt: WebGLRenderTarget | null = null;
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
    const night = lighting.glow;
    for (const draw of draws) {
      if (!this.ready(draw.id)) continue;
      const entry = this.loaded.get(draw.id);
      if (!entry) continue;
      const hide = draw.hideGroups?.length ? new Set(draw.hideGroups) : null;
      for (const child of entry.root.children[0]?.children ?? []) {
        child.visible = !hide || !hide.has(child.name);
      }
      const envScale = 1.0 - night * 0.65;
      for (const mat of entry.envTargets) {
        mat.envMapIntensity = (mat.transparent ? 1.55 : 0.92) * envScale;
      }
      entry.root.position.set(draw.at[0], draw.at[1], draw.at[2]);
      entry.root.rotation.set(0, -draw.yaw, 0);
      entry.root.scale.setScalar(draw.scale);
      entry.root.updateMatrixWorld(true);
      target.push(entry.root);
      drewAny = true;
    }
    if (drewAny) {
      syncLights(this.sky, this.sun, lighting);
      this.sky.updateMatrixWorld(true);
      this.sun.updateMatrixWorld(true);
      target.push(this.sky, this.sun);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.loaded.values()) if (entry) disposeLandmark(entry);
    this.loaded.clear();
    this.envRt?.dispose();
    this.envRt = null;
    this.sky.dispose();
    this.sun.dispose();
  }

  private async fetch(id: string): Promise<void> {
    try {
      const bytes = await this.source.load(id);
      if (!bytes || this.disposed) return;
      this.envRt ??= makeSkyEnv(this.source.renderer);
      const parsed = await parseLandmarkGlb(bytes, this.envRt.texture);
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
