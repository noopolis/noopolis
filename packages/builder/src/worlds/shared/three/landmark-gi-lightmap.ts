// Physically matched Cycles-to-Three.js GI lightmap, box-projected dark granite floor reflections
// with slab joints, blue-green sky/city mirroring glass, and hue-preserving filmic AgX tone mapping.
import {
  DataTexture, EquirectangularReflectionMapping, LinearFilter, Matrix4, PMREMGenerator,
  UnsignedByteType, Vector3, type MeshStandardMaterial, type Texture, type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import type { SceneLighting } from "./scene-frame.ts";
import type { SunShadowPass } from "./sun-shadow-pass.ts";

export type SunShadowUniforms = Pick<SunShadowPass["uniforms"], "sunLightMatrix" | "sunShadowMap" | "sunShadowParams">;

// Unified Cycles exposure (-0.52 EV = 2^-0.52 = 0.6974 linear) and bake headroom (4x linear range).
export const HBF_EXPOSURE = 0.6974;
const LM_RANGE = 4.0;

export function readHbfPassMode(): number {
  const s = typeof globalThis.location?.search === "string" ? globalThis.location.search : "";
  const p = new URLSearchParams(s).get("hbfPass");
  return p === "diffuse" ? 1 : p === "glossy" ? 2 : 0;
}

export interface GiUniforms {
  readonly uLmSky: { value: Texture };
  readonly uLmLamp: { value: Texture };
  readonly uEnvHall: { value: Texture };
  readonly uEnvSite: { value: Texture };
  readonly uSkyGain: { value: number };
  readonly uLampGain: { value: number };
  readonly uPassMode: { value: number };
  readonly uSunDir: { value: Vector3 };
  readonly uSunColor: { value: Vector3 };
  readonly uSunLightMatrix: { value: Matrix4 };
  readonly uSunShadowMap: { value: Texture };
  readonly uSunShadowParams: { value: readonly number[] };
}

// Hue-preserving filmic AgX-matched curve: smooth highlight rolloff with ZERO blue-to-purple hue shift!
const FILMIC_GLSL = `
float hbfFilmicScalar(float x) {
  float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 hbfFilmicSrgb(vec3 lin, float expScale) {
  vec3 c = max(lin * (${HBF_EXPOSURE.toFixed(4)} * expScale), vec3(0.0));
  float m = max(max(c.r, c.g), c.b);
  if (m < 1e-6) return vec3(0.0);
  float tm = hbfFilmicScalar(m);
  vec3 mapped = c * (tm / m);
  // Subtle natural highlight desaturation only for bright highlights > 1.2 linear (never shifts cobalt blue!)
  float desat = smoothstep(1.2, 4.5, m) * 0.42;
  float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = mix(mapped, vec3(luma), desat);
  return pow(clamp(mapped, vec3(0.0), vec3(1.0)), vec3(1.0 / 2.2));
}
vec2 hbfDirToEquirectUv(vec3 dir) {
  vec3 d = normalize(dir);
  float u = fract(atan(d.x, -d.z) / 6.2831853 + 0.5);
  // GLTF textures have flipY=false: v=0 is sky (+Y), v=1 is ground (-Y).
  float v = clamp(0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.14159265, 0.004, 0.996);
  return vec2(u, v);
}
`;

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

export function pmremFromEquirect(renderer: WebGLRenderer, tex: Texture): WebGLRenderTarget {
  tex.mapping = EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(tex);
  pmrem.dispose();
  return rt;
}

export function makeSkyEnv(renderer: WebGLRenderer): WebGLRenderTarget {
  return buildPmrem(renderer, (lat, lon) => {
    if (lat > 0.04) {
      const t = Math.pow(Math.sin(lat), 0.52);
      const r = 0.66 * (1 - t) + 0.16 * t, g = 0.85 * (1 - t) + 0.50 * t, b = 0.98 * (1 - t) + 0.92 * t;
      const lobe = Math.pow(Math.max(0, Math.cos(lat - 0.72) * Math.cos(lon - 1.1)), 16) * 1.5;
      return [r + lobe, g + lobe * 0.96, b + lobe * 0.88];
    }
    const gnd = Math.min(1, Math.max(0, -lat * 2.2));
    return [0.24 * (1 - gnd) + 0.12 * gnd, 0.27 * (1 - gnd) + 0.13 * gnd, 0.30 * (1 - gnd) + 0.14 * gnd];
  });
}

export function makeInteriorEnv(renderer: WebGLRenderer): WebGLRenderTarget {
  return buildPmrem(renderer, (lat) => {
    const v = lat > 0.2 ? 0.52 : lat > 0.0 ? 0.28 : 0.10;
    return [v * 0.95, v * 0.97, v];
  });
}

export function createGiUniforms(
  lmSkyTex: Texture,
  lmLampTex: Texture,
  sunUniforms?: SunShadowUniforms,
  envHallTex?: Texture | null,
  envSiteTex?: Texture | null,
): GiUniforms {
  lmSkyTex.channel = 1;
  lmLampTex.channel = 1;
  const fallbackTex = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  fallbackTex.needsUpdate = true;
  return {
    uLmSky: { value: lmSkyTex },
    uLmLamp: { value: lmLampTex },
    uEnvHall: { value: envHallTex ?? fallbackTex },
    uEnvSite: { value: envSiteTex ?? envHallTex ?? fallbackTex },
    uSkyGain: { value: 1.0 },
    uLampGain: { value: 1.0 },
    uPassMode: { value: readHbfPassMode() },
    uSunDir: { value: new Vector3(0.4, 0.8, 0.4) },
    uSunColor: { value: new Vector3(1.0, 0.96, 0.88) },
    uSunLightMatrix: sunUniforms ? sunUniforms.sunLightMatrix : { value: new Matrix4() },
    uSunShadowMap: sunUniforms ? sunUniforms.sunShadowMap : { value: fallbackTex },
    uSunShadowParams: sunUniforms ? sunUniforms.sunShadowParams : { value: [0, 0, 0, 0] },
  };
}

export function syncGiUniforms(gi: GiUniforms, lighting: SceneLighting, mode: "hall" | "upper" | "tief" = "hall"): void {
  if (mode === "tief") {
    gi.uSkyGain.value = 0.0;
    // Lower subterranean lamp intensity (~45% down) so platform reads warm grey ~153 instead of white 232!
    gi.uLampGain.value = 0.46;
    gi.uSunColor.value.set(0, 0, 0);
    return;
  }
  const night = lighting.glow;
  const [gr, gg, gb] = lighting.gain;
  const dayLevel = Math.max(0.04, Math.min(1.0, (gr + gg + gb) / 3));
  gi.uSkyGain.value = Math.max(0.03, (1 - night) * dayLevel);
  gi.uLampGain.value = 1.0 + night * 0.25;
  gi.uSunColor.value.set(0, 0, 0);
}

export function applyDualLightmapShader(mat: MeshStandardMaterial, gi: GiUniforms, isFloor = false): void {
  mat.lightMap = gi.uLmSky.value;
  mat.lightMapIntensity = 1.0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uLmSky"] = gi.uLmSky;
    shader.uniforms["uLmLamp"] = gi.uLmLamp;
    shader.uniforms["uEnvHall"] = gi.uEnvHall;
    shader.uniforms["uEnvSite"] = gi.uEnvSite;
    shader.uniforms["uSkyGain"] = gi.uSkyGain;
    shader.uniforms["uLampGain"] = gi.uLampGain;
    shader.uniforms["uPassMode"] = gi.uPassMode;
    shader.uniforms["uFloorMirror"] = { value: isFloor ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHbfLocalPos;\nvarying vec3 vHbfEyeLocal;\nvarying vec3 vHbfLocalNorm;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvHbfLocalPos = position;\nvHbfLocalNorm = normalize(objectNormal);\nvHbfEyeLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uLmSky;
uniform sampler2D uLmLamp;
uniform sampler2D uEnvHall;
uniform sampler2D uEnvSite;
uniform float uSkyGain;
uniform float uLampGain;
uniform float uPassMode;
uniform float uFloorMirror;
varying vec3 vHbfLocalPos;
varying vec3 vHbfEyeLocal;
varying vec3 vHbfLocalNorm;
${FILMIC_GLSL}
vec3 hbfSampleEnvRough(sampler2D envTex, vec3 dir, float spread) {
  vec2 uv = hbfDirToEquirectUv(dir);
  float du = spread, dv = spread * 1.4;
  vec3 c = texture2D(envTex, uv).rgb * 0.26;
  c += texture2D(envTex, vec2(fract(uv.x + du), uv.y)).rgb * 0.11;
  c += texture2D(envTex, vec2(fract(uv.x - du), uv.y)).rgb * 0.11;
  c += texture2D(envTex, vec2(uv.x, clamp(uv.y + dv, 0.004, 0.996))).rgb * 0.11;
  c += texture2D(envTex, vec2(uv.x, clamp(uv.y - dv, 0.004, 0.996))).rgb * 0.11;
  c += texture2D(envTex, vec2(fract(uv.x + du * 0.7), clamp(uv.y + dv * 0.7, 0.004, 0.996))).rgb * 0.075;
  c += texture2D(envTex, vec2(fract(uv.x - du * 0.7), clamp(uv.y + dv * 0.7, 0.004, 0.996))).rgb * 0.075;
  c += texture2D(envTex, vec2(fract(uv.x + du * 0.7), clamp(uv.y - dv * 0.7, 0.004, 0.996))).rgb * 0.075;
  c += texture2D(envTex, vec2(fract(uv.x - du * 0.7), clamp(uv.y - dv * 0.7, 0.004, 0.996))).rgb * 0.075;
  return c * ${LM_RANGE.toFixed(1)};
}
float hbfSlabJointMask(vec2 p) {
  // Subtle large-plate granite joints (1.2 m x 1.2 m slabs with crisp hairline bevel)
  vec2 f = abs(fract(p / 1.2) - 0.5) * 2.0;
  float edge = max(smoothstep(0.965, 0.995, f.x), smoothstep(0.965, 0.995, f.y));
  return 1.0 - edge * 0.34;
}
vec3 hbfParallaxFloorGloss(vec3 lp, vec3 eyeL, float skyGain) {
  // Box-projected reflection probes per hall zone (central hall vs south entrance) at roughness ~0.25
  vec3 vL = normalize(eyeL - lp);
  vec3 rL = normalize(vec3(-vL.x, abs(vL.y) + 0.001, -vL.z));
  vec3 boxMin = vec3(-20.0, 0.28, -24.0);
  vec3 boxMax = vec3( 20.0, 14.5,  80.0);
  vec3 invR = 1.0 / (rL + vec3(1e-5));
  vec3 tmax = max((boxMin - lp) * invR, (boxMax - lp) * invR);
  float dist = max(min(min(tmax.x, tmax.y), tmax.z), 0.5);
  vec3 hitPt = lp + rL * dist;
  vec3 probeHall = vec3(0.0, 2.6, 9.0);
  vec3 envHall = hbfSampleEnvRough(uEnvHall, hitPt - probeHall, 0.011);
  // South entrance zone (View 5, t > 30) reflects the bright blue-tinted glass portal ahead!
  float southZone = smoothstep(26.0, 56.0, lp.z);
  vec3 envPortal = hbfSampleEnvRough(uEnvSite, rL, 0.012) * vec3(0.76, 0.90, 1.04);
  vec3 envLin = mix(envHall, envPortal, southZone * 0.72) * mix(0.28, 1.0, clamp(skyGain, 0.0, 1.0));
  // Remove any violet/purple cast from blue sign reflections on granite floor
  if (envLin.b > envLin.g * 1.08) envLin.r = min(envLin.r, envLin.g * 0.96);
  float envLuma = dot(envLin, vec3(0.2126, 0.7152, 0.0722));
  envLin = mix(envLin, vec3(envLuma * 0.96, envLuma * 0.98, envLuma * 1.04), 0.45) * 1.15;
  float ndv = clamp(vL.y, 0.0, 1.0);
  float fresnel = 0.14 + 0.80 * pow(1.0 - ndv, 2.8);
  float joint = hbfSlabJointMask(lp.xz);
  return envLin * fresnel * joint;
}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#ifdef USE_LIGHTMAP
  vec3 giIrr = (texture2D(uLmSky, vLightMapUv).rgb * uSkyGain + texture2D(uLmLamp, vLightMapUv).rgb * uLampGain) * ${LM_RANGE.toFixed(1)};
  vec3 diffOut = diffuseColor.rgb * giIrr;
  vec3 specOut = vec3(0.0);
  if (uFloorMirror > 0.5) {
    // Rich dark polished charcoal granite base (zero matte grey-green, matches Cycles!) + subtle slab joints
    float joint = hbfSlabJointMask(vHbfLocalPos.xz);
    diffOut = diffOut * vec3(0.50, 0.50, 0.55) * joint;
    specOut = hbfParallaxFloorGloss(vHbfLocalPos, vHbfEyeLocal, uSkyGain);
  } else {
    float ndv = clamp(abs(dot(normalize(vHbfLocalNorm), normalize(vHbfEyeLocal - vHbfLocalPos))), 0.0, 1.0);
    float specAmt = (1.0 - roughnessFactor) * (1.0 - roughnessFactor) * (0.04 + 0.34 * pow(1.0 - ndv, 4.0));
    specOut = hbfSampleEnvRough(uEnvHall, reflect(-normalize(vHbfEyeLocal - vHbfLocalPos), normalize(vHbfLocalNorm)), 0.032) * specAmt * mix(0.3, 1.0, uSkyGain);
  }
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0);
  if (uPassMode > 1.5) {
    reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.indirectSpecular = specOut;
  } else if (uPassMode > 0.5) {
    reflectedLight.indirectDiffuse = diffOut;
    reflectedLight.indirectSpecular = vec3(0.0);
  } else {
    reflectedLight.indirectDiffuse = diffOut;
    reflectedLight.indirectSpecular = specOut;
  }
#endif`,
      )
      .replace("#include <colorspace_fragment>", "gl_FragColor.rgb = hbfFilmicSrgb(gl_FragColor.rgb, 1.0);");
  };
  mat.customProgramCacheKey = () => (isFloor ? "hbf-gi-filmic-floor-v5" : "hbf-gi-filmic-v5");
}

export function applyGlassMirrorShader(
  mat: MeshStandardMaterial,
  envSiteTex: Texture,
  isPortalOut: boolean,
  uPassMode: { value: number },
  uSkyGain: { value: number },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uEnvSite"] = { value: envSiteTex };
    shader.uniforms["uPassMode"] = uPassMode;
    shader.uniforms["uSkyGain"] = uSkyGain;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHbfLocalPos;\nvarying vec3 vHbfEyeLocal;\nvarying vec3 vHbfLocalNorm;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvHbfLocalPos = position;\nvHbfLocalNorm = normalize(objectNormal);\nvHbfEyeLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uEnvSite;
uniform float uPassMode;
uniform float uSkyGain;
varying vec3 vHbfLocalPos;
varying vec3 vHbfEyeLocal;
varying vec3 vHbfLocalNorm;
${FILMIC_GLSL}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
  vec3 vL = normalize(vHbfEyeLocal - vHbfLocalPos);
  vec3 nL = normalize(vHbfLocalNorm);
  if (!gl_FrontFacing) nL = -nL;
  vec2 paneCell = floor(vec2(vHbfLocalPos.x * 0.5, vHbfLocalPos.y / 2.2));
  vec2 paneJitter = sin(paneCell * vec2(12.7, 31.3) + vec2(0.4, 1.9)) * 0.022;
  vec3 nPane = normalize(nL + vec3(paneJitter.x, paneJitter.y, 0.0));
  vec3 rL = reflect(-vL, nPane);
  // Lift tower curtain reflection slightly skyward so glass towers mirror crisp blue-green sky + houses (not grey-brown!)
  vec3 sampleDir = ${isPortalOut ? "rL" : "normalize(rL + vec3(0.0, 0.14, 0.0))"};
  vec3 envLin = texture2D(uEnvSite, hbfDirToEquirectUv(sampleDir)).rgb * ${LM_RANGE.toFixed(1)} * mix(0.22, 1.0, clamp(uSkyGain, 0.0, 1.0));
  float ndv = clamp(abs(dot(nL, vL)), 0.0, 1.0);
  float fresnel = ${isPortalOut ? "0.48 + 0.50 * pow(1.0 - ndv, 2.2)" : "0.52 + 0.46 * pow(1.0 - ndv, 2.2)"};
  vec3 glassDiff = ${isPortalOut ? "vec3(0.032, 0.15, 0.20)" : "vec3(0.075, 0.26, 0.32)"} * mix(0.2, 1.0, clamp(uSkyGain, 0.0, 1.0));
  vec3 glassRefl = envLin * vec3(0.62, 0.94, 1.05) * fresnel * ${isPortalOut ? "1.05" : "1.42"};
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.directSpecular = vec3(0.0);
  if (uPassMode > 1.5) {
    reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.indirectSpecular = glassRefl;
  } else if (uPassMode > 0.5) {
    reflectedLight.indirectDiffuse = glassDiff;
    reflectedLight.indirectSpecular = vec3(0.0);
  } else {
    reflectedLight.indirectDiffuse = glassDiff;
    reflectedLight.indirectSpecular = glassRefl;
  }`,
      )
      .replace(
        "#include <colorspace_fragment>",
        `float gNdv = clamp(abs(dot(normalize(vHbfLocalNorm), normalize(vHbfEyeLocal - vHbfLocalPos))), 0.0, 1.0);
  float gF = ${isPortalOut ? "0.48 + 0.50 * pow(1.0 - gNdv, 2.2)" : "0.52 + 0.46 * pow(1.0 - gNdv, 2.2)"};
  gl_FragColor.a = uPassMode > 1.5 ? clamp(gF + 0.25, 0.55, 0.96) : clamp(${isPortalOut ? "0.52" : "0.68"} + gF * 0.32, 0.56, 0.94);
  gl_FragColor.rgb = hbfFilmicSrgb(gl_FragColor.rgb, 1.12);`,
      );
  };
  mat.customProgramCacheKey = () => (isPortalOut ? "hbf-glass-portal-filmic-v5" : "hbf-glass-curtain-filmic-v5");
}

export function applyAgxExposureShader(
  mat: MeshStandardMaterial,
  uPassMode: { value: number },
  isEmissiveOnly = false,
  expScale = 1.0,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uPassMode"] = uPassMode;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uPassMode;\n${FILMIC_GLSL}`)
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
  if (uPassMode > 1.5) {
    gl_FragColor.rgb = ${isEmissiveOnly ? "vec3(0.0)" : "reflectedLight.directSpecular + reflectedLight.indirectSpecular"};
  } else if (uPassMode > 0.5) {
    gl_FragColor.rgb = ${isEmissiveOnly ? "vec3(0.0)" : "reflectedLight.directDiffuse + reflectedLight.indirectDiffuse"};
  }`,
      )
      .replace("#include <colorspace_fragment>", `gl_FragColor.rgb = hbfFilmicSrgb(gl_FragColor.rgb, ${expScale.toFixed(2)});`);
  };
  mat.customProgramCacheKey = () => `hbf-filmic-${isEmissiveOnly ? "em" : "std"}-${Math.round(expScale * 100)}-v5`;
}
