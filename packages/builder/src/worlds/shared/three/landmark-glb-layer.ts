// Lazily loaded authored PBR landmark GLBs (Berlin Hauptbahnhof) with baked Cycles dual Global Illumination
// lightmaps (sky bounce + lamp bounce multiplied by hour of day), live shadowed sun patches from SunShadowPass,
// and soft architectural PMREM floor reflections.
import {
  Color, DirectionalLight, DoubleSide, FrontSide, Group, HemisphereLight, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Scene, Vector3,
  type Material, type Object3D, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from "three";
import {
  applyAgxExposureShader, applyGlowShader, applyStationShader, applyGlassMirrorShader, createGiUniforms,
  makeInteriorEnv, makeSkyEnv, pmremFromEquirect, readHbfPassMode, syncGiUniforms, takeBakedPictures,
  type GiUniforms, type SunShadowUniforms,
} from "./landmark-gi-lightmap.ts";
import { eyeInFrame, takeEyeDepth } from "./landmark-eye.ts";
import { landmarkShadow, type LandmarkShadow } from "./landmark-shadow.ts";
import type { LandmarkGlbDraw, SceneLighting } from "./scene-frame.ts";

export interface LandmarkSource {
  load(id: string): Promise<Uint8Array | undefined>;
  prepare(scene: Object3D, lights: Scene): Promise<unknown>;
  renderer: WebGLRenderer;
  sunUniforms?: SunShadowUniforms | undefined;
  /** Depth of the eye (eye-depth.ts), as every other shader of the scene takes it. */
  eyeDepth?: { value: number[] };
}

interface EnvTarget {
  readonly mat: MeshStandardMaterial;
  readonly baseIntensity: number;
  readonly isInterior: boolean;
  /** Glow of sunlit glass at noon; it fades with the day. */
  readonly dayGlow: number;
}

interface LoadedLandmark {
  readonly root: Group;
  readonly materials: readonly Material[];
  readonly envTargets: readonly EnvTarget[];
  readonly hallGi: GiUniforms | null;
  readonly upperGi: GiUniforms | null;
  readonly tiefGi: GiUniforms | null;
  readonly shadows: readonly LandmarkShadow[];
  readonly localEnvRts: readonly WebGLRenderTarget[];
}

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

async function parseLandmarkGlb(
  bytes: Uint8Array,
  renderer: WebGLRenderer,
  fallbackSkyEnv: Texture,
  fallbackInteriorEnv: Texture,
  sunUniforms?: SunShadowUniforms,
  eyeDepth: { value: number[] } = { value: [1, 0, 0] },
): Promise<LoadedLandmark> {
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

  const materials = new Set<Material>(), baked = takeBakedPictures(gltf.scene, materials);
  const picture = (name: string): Texture | null => baked.get(name) ?? null;
  const lmSkyTex = picture("LmSky"), lmLampTex = picture("LmLamp"), lmUpperSkyTex = picture("UpperLmSky"), lmUpperLampTex = picture("UpperLmLamp");
  const lmTiefTex = picture("TiefLm"), envSiteTex = picture("EnvSite"), envHallTex = picture("EnvHall");
  const localEnvRts: WebGLRenderTarget[] = [];
  let skyEnv = fallbackSkyEnv;
  let interiorEnv = fallbackInteriorEnv;
  if (envSiteTex) {
    const rt = pmremFromEquirect(renderer, envSiteTex);
    localEnvRts.push(rt);
    skyEnv = rt.texture;
  }
  if (envHallTex) {
    const rt = pmremFromEquirect(renderer, envHallTex);
    localEnvRts.push(rt);
    interiorEnv = rt.texture;
  }
  const eye = { value: new Vector3() };
  const hallGi = lmSkyTex && lmLampTex ? createGiUniforms(lmSkyTex, lmLampTex, sunUniforms, envHallTex, envSiteTex, eye) : null;
  const upperGi = lmUpperSkyTex && lmUpperLampTex ? createGiUniforms(lmUpperSkyTex, lmUpperLampTex, sunUniforms, envHallTex, envSiteTex, eye) : null;
  const tiefGi = lmTiefTex ? createGiUniforms(lmTiefTex, lmTiefTex, undefined, envHallTex, envSiteTex, eye) : null;
  const passModeUniform = hallGi?.uPassMode ?? { value: readHbfPassMode() };
  const skyGainUniform = hallGi?.uSkyGain ?? { value: 1.0 };

  const envTargets: EnvTarget[] = [];
  const seenTarget = new Set<MeshStandardMaterial>();
  const shadows: LandmarkShadow[] = [];

  for (const group of gltf.scene.children) {
    const isHall = group.name === "Hbf_MainHall";
    const isUpper = group.name === "Hbf_UpperStadtbahn";
    const isTief = group.name === "Hbf_Tiefbahnhof";
    const isInterior = isHall || isTief;
    const groupGi = isHall ? hallGi : isUpper ? upperGi : isTief ? tiefGi : null;
    const groupCloneCache = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    const casters: Mesh[] = [];

    group.traverse((obj) => {
      if (!(obj instanceof Mesh) || !obj.visible) return;
      obj.frustumCulled = false;
      obj.onBeforeRender = (_renderer, _scene, camera) => { eyeInFrame(camera, group, eye.value); };
      const hasColor = Boolean(obj.geometry.getAttribute("color"));
      const hasUv1 = Boolean(obj.geometry.getAttribute("uv1"));
      const rawList = Array.isArray(obj.material) ? obj.material : [obj.material];
      let castsShadow = false;
      const nextList = rawList.map((orig) => {
        if (!orig) return orig;
        if (!(orig instanceof MeshStandardMaterial)) { materials.add(orig); return orig; }
        const low = orig.name.toLowerCase();
        const isGlass = orig.transparent && low.includes("glass");
        const isHallFloor = low.includes("granitehall");
        const isGlow = low.startsWith("hbfglow");
        const isPortalText = low.includes("portalheader") || low.includes("portalletters");
        const isEmissive = orig.emissiveIntensity > 0.05 && (orig.emissive.r + orig.emissive.g + orig.emissive.b > 0.05);
        if (!isGlass && !isPortalText && !isTief) castsShadow = true;

        const wantsGi = Boolean(groupGi && hasUv1 && !isGlass && !isEmissive && !isPortalText);
        let mat: MeshStandardMaterial = orig;
        if (isGlass) {
          let phys = groupCloneCache.get(orig);
          if (!phys) {
            const isPortalIn = low.includes("glassportalin");
            const isPortalOut = low.includes("glassportal") && !isPortalIn;
            const isCurtain = low.includes("glasscurtain");
            const isVault = low.includes("glassvault");
            const p = new MeshPhysicalMaterial({
              name: orig.name,
              color: isPortalIn ? new Color(0.30, 0.74, 0.92) : isPortalOut ? new Color(0.055, 0.21, 0.26) : isCurtain ? new Color(0.075, 0.26, 0.32) : isVault ? new Color(0.44, 0.68, 0.73) : orig.color.clone(),
              roughness: isVault ? 0.35 : isPortalIn ? 0.04 : Math.min(0.04, orig.roughness),
              metalness: 0.0,
              ior: 1.54,
              reflectivity: 1.0,
              transparent: true,
              opacity: isPortalIn ? 0.26 : isPortalOut ? 0.52 : isCurtain ? 0.68 : isVault ? 0.36 : orig.opacity,
              depthWrite: false,
              side: isPortalOut || isPortalIn ? FrontSide : DoubleSide,
              ...(isPortalIn ? { emissive: new Color(0.14, 0.60, 0.86), emissiveIntensity: 0.48 } : {}),
              ...(isVault ? { emissive: new Color(0.28, 0.48, 0.54), emissiveIntensity: 0.45 } : {}),
            });
            if ((isPortalOut || isCurtain) && envSiteTex) {
              applyGlassMirrorShader(p, envSiteTex, isPortalOut, passModeUniform, skyGainUniform, eye);
            } else {
              applyAgxExposureShader(p, passModeUniform, isPortalIn || isVault, isVault ? 1.35 : 1.0);
            }
            groupCloneCache.set(orig, p);
            phys = p;
          }
          mat = phys;
        } else if (wantsGi && groupGi) {
          let cloned = groupCloneCache.get(orig);
          if (!cloned) {
            cloned = orig.clone();
            if (hasColor) cloned.vertexColors = true;
            applyStationShader(cloned, groupGi, isHall && isHallFloor ? "floor" : "baked");
            groupCloneCache.set(orig, cloned);
          }
          mat = cloned;
        } else if (isGlow) {
          mat = groupCloneCache.get(orig) ?? orig.clone();
          if (!groupCloneCache.has(orig)) applyGlowShader(mat, passModeUniform);
          groupCloneCache.set(orig, mat);
        } else {
          if (hasColor && !isGlass && !isPortalText && !groupGi) mat.vertexColors = true;
          const isOutLetters = low.includes("portalletters") && !low.includes("portallettersin");
          if (isOutLetters) { obj.renderOrder = 20; mat.transparent = true; mat.opacity = 1.0; mat.depthWrite = false; }
          const extExp = isOutLetters ? 6.0 : !isInterior && !isUpper && !isEmissive && !isPortalText ? 1.62 : 1.0;
          // One paint serves every group of the file, but each group stands in its own light; no sun gets below ground
          const paintGi = isTief && !isEmissive && !isPortalText ? tiefGi : low.startsWith("hbfpaint") && !isUpper ? hallGi : null;
          if (paintGi) {
            mat = groupCloneCache.get(orig) ?? orig.clone();
            if (!groupCloneCache.has(orig)) applyStationShader(mat, paintGi, "paint");
            groupCloneCache.set(orig, mat);
          }
          else applyAgxExposureShader(mat, passModeUniform, isEmissive || isPortalText, extExp);
        }
        materials.add(mat);
        if (!seenTarget.has(mat)) {
          seenTarget.add(mat);
          const lampLit = isInterior || (isGlow && isUpper);
          const dayGlow = low.includes("daylightglass") ? 1.42 : isGlass ? mat.emissiveIntensity : 0;
          // Keep exact Cycles PBR albedo so diffuse matches Cycles; warm lower platform stone slightly.
          if (isHallFloor) { mat.roughness = 0.20; mat.metalness = 0.0; }
          if (isTief && low.includes("granitecream")) { mat.color.setRGB(0.50, 0.47, 0.43); }
          if (low.includes("trainpart") && low.includes("glass")) {
            mat.color.setRGB(0.007, 0.010, 0.015); mat.roughness = 0.14; mat.metalness = 0.04;
          }
          if (low.includes("hallsign")) { mat.color.setRGB(0.62, 0.90, 1.06); mat.emissive.setRGB(0.62, 0.90, 1.06); mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 0.95); }
          else if ((low.includes("trainpart") || (isUpper && !isGlass && !wantsGi && !isEmissive)) && !low.includes("glass")) {
            const lum = mat.color.r + mat.color.g + mat.color.b;
            const isRed = mat.color.r > 0.16 && mat.color.g < 0.08;
            const isYellow = mat.color.r > 0.24 && mat.color.g > 0.16 && mat.color.b < 0.12;
            const gain = isRed ? 0.95 : isYellow ? 1.15 : lum > 1.5 && isTief ? 0.52 : lum > 0.14 ? 0.34 : 0;
            if (gain > 0) { mat.emissive.copy(mat.color); mat.emissiveMap = mat.map; mat.emissiveIntensity = gain; }
          } else if (low.includes("portallettersin")) {
            mat.color.setRGB(0.12, 0.22, 0.26); mat.emissive.setRGB(0, 0, 0);
            mat.emissiveIntensity = 0.0; mat.side = FrontSide;
          } else if (low.includes("portalletters")) {
            mat.color.setRGB(1.0, 1.0, 1.0); mat.emissive.setRGB(1.0, 1.0, 1.0);
            mat.emissiveIntensity = 5.0; mat.roughness = 0.1; mat.side = FrontSide;
          }
          mat.envMap = lampLit && !isGlass ? interiorEnv : skyEnv;
          const isPortalIn = low.includes("glassportalin"), isVault = low.includes("glassvault");  // Its flat panes would each mirror another tone
          const isTrainGlass = low.includes("trainpart") && low.includes("glass");
          const baseIntensity = isPortalIn || isVault ? 0.45 : low.includes("glassclear") ? 0.5 : isGlass ? 1.45 : isTrainGlass ? 0.10 : isHallFloor ? 0.25 : lampLit ? 0.35 : 0.85;
          mat.envMapIntensity = baseIntensity;
          envTargets.push({ mat, baseIntensity, isInterior: lampLit, dayGlow });
        }
        if (mat.transparent && !low.includes("glassportal") && !low.includes("portalletters")) {
          mat.depthWrite = false;
          mat.side = DoubleSide;
        }
        mat.needsUpdate = true;
        return mat;
      });
      obj.material = Array.isArray(obj.material) ? nextList : nextList[0]!;
      if (castsShadow) casters.push(obj);
    });
    const shadow = landmarkShadow(group, casters);
    if (shadow) shadows.push(shadow);
  }
  for (const mat of materials) takeEyeDepth(mat, eyeDepth);
  return { root, materials: [...materials], envTargets, hallGi, upperGi, tiefGi, shadows, localEnvRts };
}

function disposeLandmark(entry: LoadedLandmark): void {
  const textures = new Set<Texture>();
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
  for (const rt of entry.localEnvRts) rt.dispose();
}

export class LandmarkGlbLayer {
  private readonly loaded = new Map<string, LoadedLandmark | null>();
  private readonly sky = new HemisphereLight(new Color(0xa8c2de), new Color(0x52504c), 0.85);
  private readonly sun = new DirectionalLight(new Color(0xfff6e8), 1.65);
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
    for (const draw of draws) if (!this.ready(draw.id)) return true;
    return false;
  }

  /** Returns detached shadow proxies positioned in world space so SunShadowPass never reparents scene meshes. */
  shadowObjects(draws: readonly LandmarkGlbDraw[] | undefined): readonly Object3D[] {
    if (!draws?.length) return [];
    const out: Object3D[] = [];
    for (const draw of draws) {
      const entry = this.loaded.get(draw.id);
      if (!entry) continue;
      const hide = draw.hideGroups?.length ? new Set(draw.hideGroups) : null;
      if (hide?.has("Hbf_Exterior")) continue;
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

  /** Emits ready landmark GLBs, updates hour-of-day dual GI lightmap gains, and syncs lights. */
  emit(target: Object3D[], draws: readonly LandmarkGlbDraw[] | undefined, lighting: SceneLighting, skipLights = false): void {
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
      if (entry.hallGi) syncGiUniforms(entry.hallGi, lighting, "hall", draw.yaw);
      if (entry.upperGi) syncGiUniforms(entry.upperGi, lighting, "upper", draw.yaw);
      if (entry.tiefGi) syncGiUniforms(entry.tiefGi, lighting, "tief");
      const envScale = 1.0 - night * 0.62;
      for (const item of entry.envTargets) {
        item.mat.envMapIntensity = item.baseIntensity * (item.isInterior ? 0.85 + 0.15 * (1 - night) : envScale);
        if (item.dayGlow > 0) item.mat.emissiveIntensity = item.dayGlow * Math.max(0.04, 1 - night);
      }
      entry.root.position.set(draw.at[0], draw.at[1], draw.at[2]);
      entry.root.rotation.set(0, -draw.yaw, 0);
      entry.root.scale.setScalar(draw.scale);
      entry.root.updateMatrixWorld(true);
      target.push(entry.root);
      drewAny = true;
    }
    if (drewAny && !skipLights) {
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
    this.skyEnvRt?.dispose(); this.skyEnvRt = null;
    this.interiorEnvRt?.dispose(); this.interiorEnvRt = null;
    this.sky.dispose(); this.sun.dispose();
  }

  private async fetch(id: string): Promise<void> {
    try {
      const bytes = await this.source.load(id);
      if (!bytes || this.disposed) return;
      this.skyEnvRt ??= makeSkyEnv(this.source.renderer);
      this.interiorEnvRt ??= makeInteriorEnv(this.source.renderer);
      const parsed = await parseLandmarkGlb(bytes, this.source.renderer, this.skyEnvRt.texture, this.interiorEnvRt.texture, this.source.sunUniforms, this.source.eyeDepth);
      if (this.disposed) { disposeLandmark(parsed); return; }
      const probe = new Scene();
      probe.add(parsed.root, this.sky, this.sun);
      await this.source.prepare(parsed.root, probe);
      probe.clear();
      if (this.disposed) { disposeLandmark(parsed); return; }
      this.loaded.set(id, parsed);
    } catch {
      // Offline file or missing asset keeps CitySolids fallback cleanly.
    }
  }
}
