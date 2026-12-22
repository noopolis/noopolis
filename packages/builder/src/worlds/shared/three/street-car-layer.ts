// Renders real PBR 3-LOD street vehicles (near <= 40k tris, mid <= 6k, far <= 800) with Three.js
// MeshPhysicalMaterial: glossy clearcoat paint mirroring sky & trees, dark slightly transparent glass showing
// interior seats, matte black tyres, metallic alloy rims, blank yellow Dutch plates, and night headlights/taillights.
import {
  Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  PlaneGeometry, RawShaderMaterial, GLSL3, Vector3, type Material, type Object3D, type Texture, type WebGLRenderer,
} from "three";
import { loadModelFile } from "#body-models";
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
  readonly paintMats: MeshPhysicalMaterial[];
  readonly headlightMats: MeshPhysicalMaterial[];
  readonly taillightMats: MeshPhysicalMaterial[];
  readonly glassMats: MeshPhysicalMaterial[];
  readonly envMats: (MeshPhysicalMaterial | MeshStandardMaterial)[];
  used: number;
}

const NEAR_DIST_UNITS = 13.5; // ~32 m in Amsterdam (CITY_UNIT = 2.4 m)
const MID_DIST_UNITS = 34.0;  // ~82 m
const MAX_DRAW_DIST_UNITS = 75.0; // ~180 m
const MAX_VISIBLE_CARS = 96;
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
  // Soft dark under-body occlusion beneath chassis and bumpers
  float body=smoothstep(1.0,0.46,max(d.x,d.y))*smoothstep(1.24,0.52,length(d));
  // Four concentrated tyre-contact shadows right beneath each wheel patch so tyres never float
  float wheelX=0.72, wheelZ=0.58;
  vec2 w=abs(p)-vec2(wheelX,wheelZ);
  float tyre=smoothstep(0.32,0.06,length(vec2(w.x*1.55,w.y*0.85)));
  float a=clamp(body*0.78+tyre*0.65,0.0,0.96)*uAlpha;
  fragColor=vec4(0.02,0.025,0.035,a);
}`;

export class StreetCarLayer {
  private readonly renderer: WebGLRenderer;
  private readonly envMap: Texture | null;
  private readonly protos = new Map<string, CarProto | null>();
  private readonly pool = new Map<string, PooledCar[]>();
  private readonly active: PooledCar[] = [];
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
  private frame = 0;
  private disposed = false;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.envMap = createStreetCarEnvMap(renderer);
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

  private ensureProto(id: StreetCarId, lod: CarLod): CarProto | null {
    const key = this.protoKey(id, lod);
    if (this.protos.has(key)) return this.protos.get(key) ?? null;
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
      if (this.disposed) return;
      const root = new Group();
      root.add(gltf.scene);
      root.traverse((o) => {
        if (o instanceof Mesh) {
          o.frustumCulled = false;
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.protos.set(key, { root });
    } catch (error: unknown) {
      console.error("StreetCarLayer failed to load", key, error);
    }
  }

  private buildMaterial(orig: Material, paintHex: number): {
    mat: Material; kind: "paint" | "glass" | "headlight" | "taillight" | "env" | "other";
  } {
    const name = orig.name.toLowerCase();
    const env = this.envMap;
    if (name.includes("car_paint")) {
      const c = new Color(paintHex);
      const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      const isMetallicGrey = lum > 0.12 && lum < 0.68 && Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) < 0.08;
      const mat = this.patchAxisEye(new MeshPhysicalMaterial({
        color: c,
        metalness: isMetallicGrey ? 0.16 : 0.05,
        roughness: isMetallicGrey ? 0.30 : 0.36,
        clearcoat: 1.0,
        clearcoatRoughness: 0.11,
        ior: 1.5,
        reflectivity: 0.9,
        envMap: env,
        envMapIntensity: lum < 0.14 ? 0.88 : 0.68,
      }));
      return { mat, kind: "paint" };
    }
    if (name.includes("car_glass")) {
      const mat = this.patchAxisEye(new MeshPhysicalMaterial({
        color: new Color(0x080c12),
        metalness: 0.04,
        roughness: 0.06,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        ior: 1.52,
        transparent: true,
        opacity: 0.76,
        envMap: env,
        envMapIntensity: 1.05,
        depthWrite: false,
      }));
      return { mat, kind: "glass" };
    }
    if (name.includes("car_tyre")) {
      return { mat: this.patchAxisEye(new MeshStandardMaterial({ color: 0x151618, roughness: 0.90, metalness: 0.02 })), kind: "other" };
    }
    if (name.includes("car_rim")) {
      return {
        mat: this.patchAxisEye(new MeshStandardMaterial({ color: 0xc8cdd4, roughness: 0.28, metalness: 0.80, envMap: env, envMapIntensity: 0.85 })),
        kind: "env",
      };
    }
    if (name.includes("car_chrome")) {
      return {
        mat: this.patchAxisEye(new MeshStandardMaterial({ color: 0xdce0e6, roughness: 0.16, metalness: 0.90, envMap: env, envMapIntensity: 0.95 })),
        kind: "env",
      };
    }
    if (name.includes("car_headlight")) {
      return {
        mat: this.patchAxisEye(new MeshPhysicalMaterial({
          color: 0xeff3f8, roughness: 0.10, metalness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.05,
          emissive: new Color(0xfff4d6), emissiveIntensity: 0, envMap: env, envMapIntensity: 0.95,
        })),
        kind: "headlight",
      };
    }
    if (name.includes("car_taillight")) {
      return {
        mat: this.patchAxisEye(new MeshPhysicalMaterial({
          color: 0x8f0d12, roughness: 0.14, metalness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.06,
          emissive: new Color(0xff1a12), emissiveIntensity: 0, envMap: env, envMapIntensity: 0.85,
        })),
        kind: "taillight",
      };
    }
    if (name.includes("car_plate_yellow")) {
      return { mat: this.patchAxisEye(new MeshStandardMaterial({ color: 0xe6be22, roughness: 0.36, metalness: 0.06 })), kind: "other" };
    }
    if (name.includes("car_plate_blue")) {
      return { mat: this.patchAxisEye(new MeshStandardMaterial({ color: 0x123896, roughness: 0.36, metalness: 0.06 })), kind: "other" };
    }
    if (name.includes("car_interior")) {
      return { mat: this.patchAxisEye(new MeshStandardMaterial({ color: 0x26282c, roughness: 0.85, metalness: 0.0 })), kind: "other" };
    }
    return { mat: this.patchAxisEye(new MeshStandardMaterial({ color: 0x181a1e, roughness: 0.52, metalness: 0.10 })), kind: "other" };
  }

  private acquire(id: StreetCarId, lod: CarLod, paintHex: number, proto: CarProto): PooledCar {
    const key = `${id}:${lod}:${paintHex}`;
    let bucket = this.pool.get(key);
    if (!bucket) this.pool.set(key, (bucket = []));
    for (const item of bucket) {
      if (item.used !== this.frame) {
        item.used = this.frame;
        return item;
      }
    }
    const root = proto.root.clone(true);
    const paintMats: MeshPhysicalMaterial[] = [];
    const headlightMats: MeshPhysicalMaterial[] = [];
    const taillightMats: MeshPhysicalMaterial[] = [];
    const glassMats: MeshPhysicalMaterial[] = [];
    const envMats: (MeshPhysicalMaterial | MeshStandardMaterial)[] = [];
    const matCache = new Map<Material, Material>();

    root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const remapOne = (m: Material): Material => {
        let hit = matCache.get(m);
        if (!hit) {
          const built = this.buildMaterial(m, paintHex);
          hit = built.mat;
          matCache.set(m, hit);
          if (built.kind === "paint") paintMats.push(hit as MeshPhysicalMaterial);
          else if (built.kind === "glass") glassMats.push(hit as MeshPhysicalMaterial);
          else if (built.kind === "headlight") headlightMats.push(hit as MeshPhysicalMaterial);
          else if (built.kind === "taillight") taillightMats.push(hit as MeshPhysicalMaterial);
          else if (built.kind === "env") envMats.push(hit as MeshStandardMaterial);
        }
        return hit;
      };
      o.material = Array.isArray(o.material) ? o.material.map(remapOne) : remapOne(o.material);
      // Draw transparent glass cleanly after opaque interior & body parts.
      if (!Array.isArray(o.material) && o.material.transparent) o.renderOrder = 2;
    });

    const entry: PooledCar = { id, lod, paintHex, root, paintMats, headlightMats, taillightMats, glassMats, envMats, used: this.frame };
    bucket.push(entry);
    return entry;
  }

  /** Collects visible PBR cars in `tiles`, updates LODs & materials, and appends them + lights to `target`. */
  emit(tiles: readonly TileDraw[], view: AxisView, lighting: SceneLighting, target: Object3D[]): readonly Group[] {
    this.frame++;
    this.active.length = 0;
    const eye = view.perspective?.eye;
    if (!eye) return [];
    this.eyeUniform.value.set(eye[0]!, eye[1]!, eye[2]!);

    // Gather & sort nearby cars by distance to eye so nearest 96 get highest LOD cleanly at 60 fps.
    const candidates: { car: StreetCarPlacement; dist: number }[] = [];
    for (const { tile } of tiles) {
      if (!tile.cars?.length) continue;
      for (const car of tile.cars) {
        const dx = car.at[0] - eye[0]!, dy = car.at[1] - eye[1]!, dz = car.at[2] - eye[2]!;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > MAX_DRAW_DIST_UNITS) continue;
        // Quick behind-eye frustum cull (front points toward viewer, so -front is look direction).
        const away = -(dx * view.front[0] + dy * view.front[1] + dz * view.front[2]);
        if (away < -3.5) continue;
        candidates.push({ car, dist });
      }
    }
    if (!candidates.length) return [];
    candidates.sort((a, b) => a.dist - b.dist);
    const limit = Math.min(candidates.length, MAX_VISIBLE_CARS);

    const glow = Math.max(0, Math.min(1, lighting.glow));
    const day = 1 - glow;
    const envGain = 0.28 + 0.72 * day;
    const contactAlpha = Math.max(0.45, 0.90 * (1 - glow * 0.35));
    this.shadowMat.uniforms["uAlpha"]!.value = contactAlpha;

    let shadowIdx = 0;
    const groups: Group[] = [];
    for (let i = 0; i < limit; i++) {
      const { car, dist } = candidates[i]!;
      const wantLod: CarLod = dist < NEAR_DIST_UNITS ? "near" : dist < MID_DIST_UNITS ? "mid" : "far";
      // Request wanted LOD, falling back to any already-loaded LOD while streaming.
      const proto = this.ensureProto(car.id, wantLod) ?? this.ensureProto(car.id, "mid") ?? this.ensureProto(car.id, "far");
      if (!proto) continue;
      const actualLod: CarLod = this.protos.get(this.protoKey(car.id, wantLod)) ? wantLod : this.protos.get(this.protoKey(car.id, "mid")) ? "mid" : "far";
      const inst = this.acquire(car.id, actualLod, car.paintHex, proto);

      // Update reflections; parked cars stay dark at night (only driving cars switch lamps on).
      const lampsOn = !!car.moving && glow > 0.15;
      for (const m of inst.paintMats) {
        const lum = 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b;
        m.envMapIntensity = (lum < 0.14 ? 0.88 : 0.68) * envGain;
      }
      for (const m of inst.glassMats) m.envMapIntensity = 1.00 * envGain;
      for (const m of inst.envMats) m.envMapIntensity = 0.88 * envGain;
      for (const m of inst.headlightMats) m.emissiveIntensity = lampsOn ? glow * 3.0 : 0;
      for (const m of inst.taillightMats) m.emissiveIntensity = lampsOn ? glow * 2.5 : 0;

      // GLB front is +Z (glTF); street car yaw aligns length along (-sin(yaw), cos(yaw)) -> rotate Y by -yaw.
      const rotY = -car.yaw;
      // Exact tyre-tread contact on the paving surface (zero floating, zero sunk rims).
      inst.root.position.set(car.at[0], car.at[1] - 0.002, car.at[2]);
      inst.root.rotation.set(0, rotY, 0);
      inst.root.scale.setScalar(car.scale);
      inst.root.updateMatrixWorld(true);

      // Soft dark under-body + 4-tyre contact shadow cleanly above the paving surface.
      const spec = STREET_CAR_SPECS[car.id];
      const sh = this.shadows[shadowIdx++] ??= new Mesh(this.shadowGeo, this.shadowMat);
      sh.frustumCulled = false;
      sh.position.set(car.at[0], car.at[1] + 0.006, car.at[2]);
      sh.rotation.set(0, rotY, 0);
      sh.scale.set(spec.widthM * car.scale * 1.18, 1, spec.lengthM * car.scale * 1.10);
      sh.updateMatrixWorld(true);
      target.push(sh, inst.root);
      this.active.push(inst);
      groups.push(inst.root);
    }

    if (groups.length) {
      this.syncLights(lighting);
      target.push(this.sky, this.sun, this.fill);
    }

    // Evict idle pooled clones cleanly.
    if (this.frame % 60 === 0) {
      for (const [key, bucket] of this.pool) {
        const kept = bucket.filter((b) => this.frame - b.used <= IDLE_FRAMES);
        if (kept.length !== bucket.length) this.pool.set(key, kept);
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
      // Opposing sky + opposite-facade bounce so shadowed car flanks stay crisp and readable.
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
    this.envMap?.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
    this.pool.clear();
    this.protos.clear();
  }
}
