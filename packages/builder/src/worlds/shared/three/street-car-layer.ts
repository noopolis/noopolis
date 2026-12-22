// Renders real PBR 3-LOD street vehicles (near <= 40k tris, mid <= 6k, far <= 800) with shared material
// pools (zero per-clone material leaks), smooth clearcoat paint mirroring sky & trees, dark translucent
// glass showing interior seats, matte black tyres, alloy rims, blank yellow Dutch plates, and dark parked
// night lamps. On low-tier mobile, uses earlier mid/far LODs, skips clearcoat double-pass, and defers new
// GLB loads during active camera motion to stay within the 60 fps frame budget.
import {
  Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  PlaneGeometry, RawShaderMaterial, GLSL3, Vector3, type Material, type Object3D, type Texture, type WebGLRenderer,
} from "three";
import { loadModelFile } from "#body-models";
import { qualityChoice } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import type { SceneLighting, TileDraw } from "./scene-frame.ts";
import { STREET_CAR_SPECS, type StreetCarId, type StreetCarPlacement } from "./street-car-catalog.ts";
import { createStreetCarEnvMap } from "./street-car-env.ts";

export type CarLod = "near" | "mid" | "far";

interface CarProto {
  readonly root: Group;
}

interface PooledCar {
  readonly id: StreetCarId;
  readonly lod: CarLod;
  readonly paintHex: number;
  readonly root: Group;
  used: number;
}

const IDLE_FRAMES = 180;

const shadowVertex = `precision highp float;
in vec3 position; in vec2 uv;
uniform mat4 projectionMatrix; uniform mat4 modelViewMatrix;
out vec2 vUv;
void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

const shadowFragment = `precision highp float;
in vec2 vUv;
uniform float uAlpha;
out vec4 fragColor;
void main(){
  vec2 p=vUv*2.-1.;
  vec2 d=abs(p);
  float body=smoothstep(1.0,0.46,max(d.x,d.y))*smoothstep(1.24,0.52,length(d));
  vec2 w=abs(p)-vec2(0.72,0.58);
  float tyre=smoothstep(0.32,0.06,length(vec2(w.x*1.55,w.y*0.85)));
  float a=clamp(body*0.78+tyre*0.65,0.0,0.96)*uAlpha;
  fragColor=vec4(0.02,0.025,0.035,a);
}`;

function disposeObjectResources(root: Object3D, disposeMaterials: boolean): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry?.dispose();
    if (!disposeMaterials) return;
    const mat = o.material;
    if (Array.isArray(mat)) for (const m of mat) m.dispose();
    else mat?.dispose();
  });
}

export class StreetCarLayer {
  private readonly envMap: Texture | null;
  private readonly protos = new Map<string, CarProto | null>();
  private readonly pool = new Map<string, PooledCar[]>();
  private readonly sharedMats = new Map<string, Material>();
  private readonly paintMats: (MeshPhysicalMaterial | MeshStandardMaterial)[] = [];
  private readonly glassMats: (MeshPhysicalMaterial | MeshStandardMaterial)[] = [];
  private readonly envMats: MeshStandardMaterial[] = [];
  private readonly headlightMats: (MeshPhysicalMaterial | MeshStandardMaterial)[] = [];
  private readonly taillightMats: (MeshPhysicalMaterial | MeshStandardMaterial)[] = [];
  private readonly shadows: Mesh[] = [];
  private readonly shadowGeo = new PlaneGeometry(1, 1);
  private readonly shadowMat = new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader: shadowVertex, fragmentShader: shadowFragment,
    uniforms: { uAlpha: { value: 0.62 } }, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  private readonly sun = new DirectionalLight(0xfff6e5, 2.2);
  private readonly sky = new HemisphereLight(0xb8d4f5, 0x45474c, 0.95);
  private readonly fill = new DirectionalLight(0xa8c8f0, 0.45);
  private readonly eyeUniform = { value: new Vector3() };
  private readonly lastEye = new Vector3(NaN, NaN, NaN);
  private frame = 0;
  private disposed = false;

  constructor(renderer?: WebGLRenderer) {
    this.envMap = renderer ? createStreetCarEnvMap(renderer) : null;
    this.shadowGeo.rotateX(-Math.PI / 2);
  }

  /** AxisCamera folds view into projectionMatrix (identity viewMatrix); supply true camera eye to Three.js PBR. */
  private patchAxisEye<T extends MeshStandardMaterial | MeshPhysicalMaterial>(mat: T): T {
    const uEye = this.eyeUniform;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms["uCarEye"] = uEye;
      shader.vertexShader = `uniform vec3 uCarEye;\n` + shader.vertexShader.replace(
        "vViewPosition = - mvPosition.xyz;",
        "vViewPosition = uCarEye - mvPosition.xyz;",
      );
    };
    mat.customProgramCacheKey = () => "street-car-axis-eye-v1";
    return mat;
  }

  private protoKey(id: StreetCarId, lod: CarLod): string {
    return `${id}:${lod}`;
  }

  private ensureProto(id: StreetCarId, lod: CarLod, allowFetch: boolean): CarProto | null {
    const key = this.protoKey(id, lod);
    if (this.protos.has(key)) return this.protos.get(key) ?? null;
    if (!allowFetch) return null;
    this.protos.set(key, null);
    void this.fetchProto(id, lod, key);
    return null;
  }

  private async fetchProto(id: StreetCarId, lod: CarLod, key: string): Promise<void> {
    try {
      const [bytes, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        loadModelFile(`street-cars/${id}-${lod}`),
        import("three/examples/jsm/loaders/GLTFLoader.js"),
        import("three/examples/jsm/libs/meshopt_decoder.module.js"),
      ]);
      await MeshoptDecoder.ready;
      if (this.disposed) return;
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const gltf = await loader.parseAsync(copy.buffer, "");
      if (this.disposed) { disposeObjectResources(gltf.scene, true); return; }
      const root = new Group();
      root.add(gltf.scene);
      root.traverse((o) => { if (o instanceof Mesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; } });
      this.protos.set(key, { root });
    } catch (error: unknown) {
      console.error("StreetCarLayer failed to load", key, error);
    }
  }

  /** Returns a shared cached material for `(semanticName, paintHex, lampsOn, lowTier)` so clones never allocate GPU materials. */
  private sharedMaterial(orig: Material, paintHex: number, lampsOn: boolean, lowTier: boolean): Material {
    const name = orig.name.toLowerCase();
    const env = this.envMap;
    const tierTag = lowTier ? "L" : "H";
    if (name.includes("car_paint")) {
      const key = `paint:${paintHex}:${tierTag}`;
      let hit = this.sharedMats.get(key);
      if (!hit) {
        const c = new Color(paintHex);
        const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
        const isMetallicGrey = lum > 0.12 && lum < 0.68 && Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 0.08;
        const m = lowTier
          ? this.patchAxisEye(new MeshStandardMaterial({
            color: c, metalness: isMetallicGrey ? 0.22 : 0.12, roughness: 0.26, envMap: env, envMapIntensity: lum < 0.14 ? 0.85 : 0.65,
          }))
          : this.patchAxisEye(new MeshPhysicalMaterial({
            color: c, metalness: isMetallicGrey ? 0.16 : 0.05, roughness: isMetallicGrey ? 0.30 : 0.36,
            clearcoat: 1.0, clearcoatRoughness: 0.11, ior: 1.5, reflectivity: 0.9,
            envMap: env, envMapIntensity: lum < 0.14 ? 0.88 : 0.68,
          }));
        this.sharedMats.set(key, m);
        this.paintMats.push(m);
        hit = m;
      }
      return hit;
    }
    if (name.includes("car_glass")) {
      const key = `glass:${tierTag}`;
      let hit = this.sharedMats.get(key);
      if (!hit) {
        const m = lowTier
          ? this.patchAxisEye(new MeshStandardMaterial({
            color: 0x090d14, metalness: 0.10, roughness: 0.10, envMap: env, envMapIntensity: 0.95,
          }))
          : this.patchAxisEye(new MeshPhysicalMaterial({
            color: new Color(0x080c12), metalness: 0.04, roughness: 0.06, clearcoat: 1.0, clearcoatRoughness: 0.04,
            ior: 1.52, transparent: true, opacity: 0.76, envMap: env, envMapIntensity: 1.05, depthWrite: false,
          }));
        this.sharedMats.set(key, m);
        this.glassMats.push(m);
        hit = m;
      }
      return hit;
    }
    // Tyres, rims, seats and trim are open shells: both sides draw, so nobody looks through a wheel arch.
    if (name.includes("car_tyre")) return this.cachedStatic("tyre", () =>
      this.patchAxisEye(new MeshStandardMaterial({ side: DoubleSide, color: 0x151618, roughness: 0.90, metalness: 0.02 })));
    if (name.includes("car_rim")) return this.cachedStatic("rim", () => {
      const m = this.patchAxisEye(new MeshStandardMaterial({ side: DoubleSide, color: 0x9ea5ae, roughness: 0.30, metalness: 0.82, envMap: env, envMapIntensity: 0.88 }));
      this.envMats.push(m);
      return m;
    });
    if (name.includes("car_chrome")) return this.cachedStatic("chrome", () => {
      const m = this.patchAxisEye(new MeshStandardMaterial({ color: 0xdce0e6, roughness: 0.16, metalness: 0.90, envMap: env, envMapIntensity: 0.95 }));
      this.envMats.push(m);
      return m;
    });
    if (name.includes("car_headlight")) {
      const key = `head:${lampsOn ? 1 : 0}:${tierTag}`;
      return this.cachedStatic(key, () => {
        const m = lowTier
          ? this.patchAxisEye(new MeshStandardMaterial({
            color: 0x7c8692, roughness: 0.12, metalness: 0.56,
            emissive: new Color(0xfff4d6), emissiveIntensity: 0, envMap: env, envMapIntensity: 1.05,
          }))
          : this.patchAxisEye(new MeshPhysicalMaterial({
            color: 0x7c8692, roughness: 0.10, metalness: 0.58, clearcoat: 1.0, clearcoatRoughness: 0.04,
            emissive: new Color(0xfff4d6), emissiveIntensity: 0, envMap: env, envMapIntensity: 1.15,
          }));
        if (lampsOn) this.headlightMats.push(m);
        return m;
      });
    }
    if (name.includes("car_taillight")) {
      const key = `tail:${lampsOn ? 1 : 0}`;
      return this.cachedStatic(key, () => {
        const m = this.patchAxisEye(new MeshStandardMaterial({
          color: 0x8f0d12, roughness: 0.16, metalness: 0.12,
          emissive: new Color(0xff1a12), emissiveIntensity: 0, envMap: env, envMapIntensity: 0.85,
        }));
        if (lampsOn) this.taillightMats.push(m);
        return m;
      });
    }
    if (name.includes("car_plate_yellow")) return this.cachedStatic("plateY", () =>
      this.patchAxisEye(new MeshStandardMaterial({ color: 0xe6be22, roughness: 0.36, metalness: 0.06 })));
    if (name.includes("car_plate_blue")) return this.cachedStatic("plateB", () =>
      this.patchAxisEye(new MeshStandardMaterial({ color: 0x123896, roughness: 0.36, metalness: 0.06 })));
    if (name.includes("car_interior")) return this.cachedStatic("interior", () =>
      this.patchAxisEye(new MeshStandardMaterial({ side: DoubleSide, color: 0x26282c, roughness: 0.85, metalness: 0.0 })));
    return this.cachedStatic("trim", () =>
      this.patchAxisEye(new MeshStandardMaterial({ side: DoubleSide, color: 0x181a1e, roughness: 0.52, metalness: 0.10 })));
  }

  private cachedStatic(key: string, make: () => Material): Material {
    let hit = this.sharedMats.get(key);
    if (!hit) this.sharedMats.set(key, (hit = make()));
    return hit;
  }

  private acquire(id: StreetCarId, lod: CarLod, paintHex: number, lampsOn: boolean, lowTier: boolean, proto: CarProto): PooledCar {
    const key = `${id}:${lod}:${paintHex}:${lampsOn ? 1 : 0}:${lowTier ? 1 : 0}`;
    let bucket = this.pool.get(key);
    if (!bucket) this.pool.set(key, (bucket = []));
    for (const item of bucket) {
      if (item.used !== this.frame) {
        item.used = this.frame;
        return item;
      }
    }
    const root = proto.root.clone(true);
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const remap = (m: Material): Material => this.sharedMaterial(m, paintHex, lampsOn, lowTier);
      o.material = Array.isArray(o.material) ? o.material.map(remap) : remap(o.material);
      if (!Array.isArray(o.material) && o.material.transparent) o.renderOrder = 2;
    });
    const entry: PooledCar = { id, lod, paintHex, root, used: this.frame };
    bucket.push(entry);
    return entry;
  }

  /** Number of cached shared materials (exposed for disposal/leak tests). */
  get sharedMaterialCount(): number { return this.sharedMats.size; }

  /** Collects visible PBR cars in `tiles`, updates LODs & shared materials, and appends them + lights to `target`. */
  emit(tiles: readonly TileDraw[], view: AxisView, lighting: SceneLighting, target: Object3D[]): readonly Group[] {
    this.frame++;
    const eye = view.perspective?.eye;
    if (!eye) return [];
    const ex = eye[0]!, ey = eye[1]!, ez = eye[2]!;
    const moved = Number.isFinite(this.lastEye.x) ? Math.hypot(ex - this.lastEye.x, ey - this.lastEye.y, ez - this.lastEye.z) : 0;
    this.lastEye.set(ex, ey, ez);
    this.eyeUniform.value.set(ex, ey, ez);

    const lowTier = qualityChoice() === "low" || (typeof globalThis.innerWidth === "number" && globalThis.innerWidth > 0 && globalThis.innerWidth <= 540);
    const nearDist = lowTier ? 4.5 : 13.5;
    const midDist = lowTier ? 14.0 : 34.0;
    const maxDrawDist = lowTier ? 30.0 : 75.0;
    const maxVisible = lowTier ? 14 : 88;
    // Defer new GLB loads during active mobile camera motion so p95 stays locked to 16.7 ms/f.
    const allowNewFetch = !lowTier || moved < 0.04;

    const candidates: { car: StreetCarPlacement; dist: number }[] = [];
    for (const { tile } of tiles) {
      if (!tile.cars?.length) continue;
      for (const car of tile.cars) {
        const dx = car.at[0] - ex, dy = car.at[1] - ey, dz = car.at[2] - ez;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > maxDrawDist) continue;
        const away = -(dx * view.front[0] + dy * view.front[1] + dz * view.front[2]);
        if (away < -3.5) continue;
        candidates.push({ car, dist });
      }
    }
    if (!candidates.length) return [];
    candidates.sort((a, b) => a.dist - b.dist);
    const limit = Math.min(candidates.length, maxVisible);

    const glow = Math.max(0, Math.min(1, lighting.glow));
    const day = 1 - glow;
    const envGain = 0.28 + 0.72 * day;
    this.shadowMat.uniforms["uAlpha"]!.value = Math.max(0.45, 0.90 * (1 - glow * 0.35));

    // Update shared material uniforms once per frame (O(16) instead of O(N_cars * 11)).
    for (const m of this.paintMats) {
      const lum = 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b;
      m.envMapIntensity = (lum < 0.14 ? 0.88 : 0.68) * envGain;
    }
    for (const m of this.glassMats) m.envMapIntensity = 1.00 * envGain;
    for (const m of this.envMats) m.envMapIntensity = 0.88 * envGain;
    for (const m of this.headlightMats) m.emissiveIntensity = glow * 3.0;
    for (const m of this.taillightMats) m.emissiveIntensity = glow * 2.5;

    let shadowIdx = 0;
    const groups: Group[] = [];
    for (let i = 0; i < limit; i++) {
      const { car, dist } = candidates[i]!;
      const wantLod: CarLod = dist < nearDist ? "near" : dist < midDist ? "mid" : "far";
      const proto = this.ensureProto(car.id, wantLod, allowNewFetch)
        ?? this.ensureProto(car.id, "mid", allowNewFetch)
        ?? this.ensureProto(car.id, "far", allowNewFetch);
      if (!proto) continue;
      const actualLod: CarLod = this.protos.get(this.protoKey(car.id, wantLod)) ? wantLod : this.protos.get(this.protoKey(car.id, "mid")) ? "mid" : "far";
      const lampsOn = !!car.moving && glow > 0.15;
      const inst = this.acquire(car.id, actualLod, car.paintHex, lampsOn, lowTier, proto);

      const rotY = -car.yaw;
      inst.root.position.set(car.at[0], car.at[1] - 0.002, car.at[2]);
      inst.root.rotation.set(0, rotY, 0);
      inst.root.scale.setScalar(car.scale);
      inst.root.updateMatrixWorld(true);

      const spec = STREET_CAR_SPECS[car.id];
      const sh = this.shadows[shadowIdx++] ??= new Mesh(this.shadowGeo, this.shadowMat);
      sh.frustumCulled = false;
      sh.position.set(car.at[0], car.at[1] + 0.006, car.at[2]);
      sh.rotation.set(0, rotY, 0);
      sh.scale.set(spec.widthM * car.scale * 1.18, 1, spec.lengthM * car.scale * 1.10);
      sh.updateMatrixWorld(true);
      target.push(sh, inst.root);
      groups.push(inst.root);
    }

    if (groups.length) {
      this.syncLights(lighting);
      target.push(this.sky, this.sun, this.fill);
    }

    if (this.frame % 60 === 0) {
      for (const [key, bucket] of this.pool) {
        const kept = bucket.filter((b) => this.frame - b.used <= IDLE_FRAMES);
        if (kept.length === 0) this.pool.delete(key);
        else if (kept.length !== bucket.length) this.pool.set(key, kept);
      }
    }
    return groups;
  }

  private syncLights(lighting: SceneLighting): void {
    const glow = Math.max(0, Math.min(1, lighting.glow));
    const s = lighting.sun;
    if (s) {
      const sx = s.direction[0] * 100, sy = Math.max(18, s.direction[1] * 100), sz = s.direction[2] * 100;
      this.sun.position.set(sx, sy, sz);
      this.sun.color.setRGB(s.color[0], s.color[1], s.color[2]);
      this.sun.intensity = (1 - glow * 0.88) * 2.2;
      this.sky.color.setRGB(0.84, 0.90, 0.98);
      this.sky.groundColor.setRGB(0.56, 0.54, 0.52);
      this.sky.intensity = 0.48 + 1.48 * (1 - glow * 0.74);
      this.fill.position.set(-sx, 38, -sz);
    } else {
      this.sun.position.set(40, 80, 35);
      this.sun.color.setRGB(lighting.gain[0], lighting.gain[1], lighting.gain[2]);
      this.sun.intensity = 1.9 * (1 - glow * 0.82);
      this.sky.color.setRGB(0.84, 0.90, 0.98);
      this.sky.groundColor.setRGB(0.56, 0.54, 0.52);
      this.sky.intensity = 0.48 + 1.35 * (1 - glow * 0.74);
      this.fill.position.set(-40, 36, -35);
    }
    this.fill.color.setHex(glow > 0.35 ? 0xffcf88 : 0xc4daf2);
    this.fill.intensity = glow > 0.35 ? 0.92 * glow : 1.15 * (1 - glow);
  }

  dispose(): void {
    this.disposed = true;
    for (const m of this.sharedMats.values()) m.dispose();
    this.sharedMats.clear();
    this.paintMats.length = this.glassMats.length = this.envMats.length = this.headlightMats.length = this.taillightMats.length = 0;
    for (const proto of this.protos.values()) if (proto) disposeObjectResources(proto.root, true);
    this.protos.clear(); this.pool.clear(); this.shadows.length = 0;
    this.envMap?.dispose(); this.shadowGeo.dispose(); this.shadowMat.dispose();
  }
}
