// The dressing of the Berlin Hauptbahnhof model: its baked light for each group, glass, glowing signs and shadows, and
// how all of it follows the hour of day. landmark-glb-layer.ts loads the file and draws it.
import {
  Color, DoubleSide, FrontSide, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector3,
  type Material, type Object3D, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from "three";
import {
  applyAgxExposureShader, applyGlassMirrorShader, applyGlowShader, applyStationShader, createHbfUniforms,
  pmremFromEquirect, readHbfPassMode, syncHbfUniforms, takeBakedPictures,
} from "./landmark-hbf-gi.ts";
import type { SunShadowUniforms } from "./landmark-gi-lightmap.ts";
import { eyeInFrame } from "./landmark-eye.ts";
import { landmarkShadow, type LandmarkShadow } from "./landmark-shadow.ts";
import type { SceneLighting } from "./scene-frame.ts";

/** What a dressed landmark hands to the layer that draws it. */
export interface LandmarkDressing {
  readonly materials: readonly Material[];
  readonly shadows: readonly LandmarkShadow[];
  /** Sets its light for the hour; the building stands turned by `yaw`. */
  readonly sync: (lighting: SceneLighting, yaw: number) => void;
  /** Releases close-range detail when the building leaves the active draw list. */
  readonly away?: () => void;
  /** Pictures that no material holds. */
  readonly textures?: readonly Texture[];
  readonly envs?: readonly WebGLRenderTarget[];
  /** Its shader takes the city's own light and needs no lamps of this layer. */
  readonly ownLight?: boolean;
}

export interface LandmarkEnvs {
  readonly renderer: WebGLRenderer;
  readonly sky: Texture;
  readonly interior: Texture;
  readonly sunUniforms?: SunShadowUniforms | undefined;
}

interface EnvTarget {
  readonly mat: MeshStandardMaterial;
  readonly baseIntensity: number;
  readonly isInterior: boolean;
  /** Glow of sunlit glass at noon; it fades with the day. */
  readonly dayGlow: number;
}

/** Whether a landmark file holds the Hauptbahnhof, by the names of its groups. */
export const isHbfModel = (scene: Object3D): boolean => scene.children.some((group) => group.name.startsWith("Hbf_"));

export function dressHbf(scene: Object3D, envs: LandmarkEnvs): LandmarkDressing {
  const sunUniforms = envs.sunUniforms;
  const materials = new Set<Material>(), baked = takeBakedPictures(scene, materials);
  const picture = (name: string): Texture | null => baked.get(name) ?? null;
  const lmSkyTex = picture("LmSky"), lmLampTex = picture("LmLamp"), lmUpperSkyTex = picture("UpperLmSky"), lmUpperLampTex = picture("UpperLmLamp");
  const lmTiefTex = picture("TiefLm"), envSiteTex = picture("EnvSite"), envHallTex = picture("EnvHall");
  const localEnvRts: WebGLRenderTarget[] = [];
  let skyEnv = envs.sky;
  let interiorEnv = envs.interior;
  if (envSiteTex) {
    const rt = pmremFromEquirect(envs.renderer, envSiteTex);
    localEnvRts.push(rt);
    skyEnv = rt.texture;
  }
  if (envHallTex) {
    const rt = pmremFromEquirect(envs.renderer, envHallTex);
    localEnvRts.push(rt);
    interiorEnv = rt.texture;
  }
  const eye = { value: new Vector3() };
  const hallGi = lmSkyTex && lmLampTex ? createHbfUniforms(lmSkyTex, lmLampTex, sunUniforms, envHallTex, envSiteTex, eye) : null;
  const upperGi = lmUpperSkyTex && lmUpperLampTex ? createHbfUniforms(lmUpperSkyTex, lmUpperLampTex, sunUniforms, envHallTex, envSiteTex, eye) : null;
  const tiefGi = lmTiefTex ? createHbfUniforms(lmTiefTex, lmTiefTex, undefined, envHallTex, envSiteTex, eye) : null;
  const passModeUniform = hallGi?.uPassMode ?? { value: readHbfPassMode() };
  const skyGainUniform = hallGi?.uSkyGain ?? { value: 1.0 };

  const envTargets: EnvTarget[] = [];
  const seenTarget = new Set<MeshStandardMaterial>();
  const shadows: LandmarkShadow[] = [];

  for (const group of scene.children) {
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
  const sync = (lighting: SceneLighting, yaw: number): void => {
    const night = lighting.glow;
    if (hallGi) syncHbfUniforms(hallGi, lighting, "hall", yaw);
    if (upperGi) syncHbfUniforms(upperGi, lighting, "upper", yaw);
    if (tiefGi) syncHbfUniforms(tiefGi, lighting, "tief");
    const envScale = 1.0 - night * 0.62;
    for (const item of envTargets) {
      item.mat.envMapIntensity = item.baseIntensity * (item.isInterior ? 0.85 + 0.15 * (1 - night) : envScale);
      if (item.dayGlow > 0) item.mat.emissiveIntensity = item.dayGlow * Math.max(0.04, 1 - night);
    }
  };
  return { materials: [...materials], shadows, sync, envs: localEnvRts };
}
