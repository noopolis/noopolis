// Dual Cycles Global Illumination lightmap shader (sky bounce + interior lamp bounce scaled by
// hour of day) with live shadowed directional sun patches from SunShadowPass and PMREM env maps.
import {
  DataTexture, EquirectangularReflectionMapping, LinearFilter, Matrix4, PMREMGenerator,
  UnsignedByteType, Vector3, type MeshStandardMaterial, type Texture, type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import type { SceneLighting } from "./scene-frame.ts";
import type { SunShadowPass } from "./sun-shadow-pass.ts";

export type SunShadowUniforms = Pick<SunShadowPass["uniforms"], "sunLightMatrix" | "sunShadowMap" | "sunShadowParams">;

export interface GiUniforms {
  readonly uLmSky: { value: Texture };
  readonly uLmLamp: { value: Texture };
  readonly uEnvHall: { value: Texture };
  readonly uSkyGain: { value: number };
  readonly uLampGain: { value: number };
  readonly uSunDir: { value: Vector3 };
  readonly uSunColor: { value: Vector3 };
  readonly uSunLightMatrix: { value: Matrix4 };
  readonly uSunShadowMap: { value: Texture };
  readonly uSunShadowParams: { value: readonly number[] };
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

export const HBF_EXPOSURE = {
  hall: 0.68,
  upper: 1.42,
  tief: 0.88,
} as const;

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
      const r = 0.66 * (1 - t) + 0.16 * t;
      const g = 0.85 * (1 - t) + 0.50 * t;
      const b = 0.98 * (1 - t) + 0.92 * t;
      const sun = Math.max(0, Math.cos(lat - 0.72) * Math.cos(lon - 1.1));
      const lobe = Math.pow(sun, 16) * 1.5;
      return [r + lobe, g + lobe * 0.96, b + lobe * 0.88];
    }
    const gnd = Math.min(1, Math.max(0, -lat * 2.2));
    return [0.24 * (1 - gnd) + 0.12 * gnd, 0.27 * (1 - gnd) + 0.13 * gnd, 0.30 * (1 - gnd) + 0.14 * gnd];
  });
}

export function makeInteriorEnv(renderer: WebGLRenderer): WebGLRenderTarget {
  return buildPmrem(renderer, (lat, lon) => {
    // Cool-neutral Berlin Hbf mirror map for polished granite: bright skylight + gallery reflections at grazing angles
    // broken by soft dark vertical column/crowd silhouettes (calibrated to video B-R = 20..30).
    const colSil = Math.abs(Math.sin(lon * 3.0 + 0.6)) > 0.84;
    if (lat > 0.26) {
      const vault = Math.sin(lon * 2.0 + 0.4) > -0.25;
      const glare = colSil ? 0.14 : vault ? (0.78 + 0.18 * Math.pow(Math.sin(lat), 0.5)) : 0.24;
      return [glare * 0.92, glare * 0.95, glare * 1.0];
    }
    if (lat > 0.03) {
      if (colSil) return [0.10, 0.11, 0.13];
      const shop = 0.5 + 0.5 * Math.cos(lon * 2.0 + 0.2);
      return [0.54 + 0.34 * shop, 0.56 + 0.34 * shop, 0.63 + 0.34 * shop];
    }
    return [0.10, 0.11, 0.14];
  });
}

export function createGiUniforms(
  lmSkyTex: Texture,
  lmLampTex: Texture,
  sunUniforms?: SunShadowUniforms,
  envHallTex?: Texture | null,
): GiUniforms {
  lmSkyTex.channel = 1;
  lmLampTex.channel = 1;
  const fallbackTex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  fallbackTex.needsUpdate = true;
  return {
    uLmSky: { value: lmSkyTex },
    uLmLamp: { value: lmLampTex },
    uEnvHall: { value: envHallTex ?? fallbackTex },
    uSkyGain: { value: 1.45 },
    uLampGain: { value: 1.25 },
    uSunDir: { value: new Vector3(0.4, 0.8, 0.4) },
    uSunColor: { value: new Vector3(1.0, 0.96, 0.88) },
    uSunLightMatrix: sunUniforms ? sunUniforms.sunLightMatrix : { value: new Matrix4() },
    uSunShadowMap: sunUniforms ? sunUniforms.sunShadowMap : { value: fallbackTex },
    uSunShadowParams: sunUniforms ? sunUniforms.sunShadowParams : { value: [0, 0, 0, 0] },
  };
}

export function syncGiUniforms(gi: GiUniforms, lighting: SceneLighting, mode: "hall" | "upper" | "tief" = "hall"): void {
  const exp = HBF_EXPOSURE[mode];
  if (mode === "tief") {
    // Subterranean Tiefbahnhof exposure zone: ZERO sky light, cool-neutral LED bounce!
    gi.uSkyGain.value = 0.0;
    gi.uLampGain.value = 1.65 * exp;
    gi.uSunColor.value.set(0, 0, 0);
    return;
  }
  const night = lighting.glow;
  const [gr, gg, gb] = lighting.gain;
  const dayLevel = Math.max(0.08, (gr + gg + gb) / 3);
  const skyScale = mode === "upper" ? 1.45 : 1.02;
  const lampBase = mode === "upper" ? 1.35 : 0.88;
  gi.uSkyGain.value = Math.max(0.04, (1 - night) * dayLevel * skyScale * exp);
  gi.uLampGain.value = (lampBase + night * 0.45) * exp;
  const s = lighting.sun;
  if (s && s.elevation > 0.5) {
    gi.uSunDir.value.set(s.direction[0], s.direction[1], s.direction[2]).normalize();
    const sunMult = mode === "hall" ? 0.75 * exp : 0.95 * exp;
    gi.uSunColor.value.set(s.color[0] * s.exposure * sunMult, s.color[1] * s.exposure * sunMult, s.color[2] * s.exposure * sunMult);
  } else {
    gi.uSunColor.value.set(0, 0, 0);
  }
}

export function applyDualLightmapShader(mat: MeshStandardMaterial, gi: GiUniforms, isFloor = false): void {
  mat.lightMap = gi.uLmSky.value;
  mat.lightMapIntensity = 1.0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uLmSky"] = gi.uLmSky;
    shader.uniforms["uLmLamp"] = gi.uLmLamp;
    shader.uniforms["uEnvHall"] = gi.uEnvHall;
    shader.uniforms["uSkyGain"] = gi.uSkyGain;
    shader.uniforms["uLampGain"] = gi.uLampGain;
    shader.uniforms["uSunDir"] = gi.uSunDir;
    shader.uniforms["uSunColor"] = gi.uSunColor;
    shader.uniforms["uSunLightMatrix"] = gi.uSunLightMatrix;
    shader.uniforms["uSunShadowMap"] = gi.uSunShadowMap;
    shader.uniforms["uSunShadowParams"] = gi.uSunShadowParams;
    shader.uniforms["uFloorMirror"] = { value: isFloor ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHbfWorldPos;\nvarying vec3 vHbfWorldNorm;\nvarying vec3 vHbfLocalPos;\nvarying vec3 vHbfEyeLocal;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvHbfWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHbfWorldNorm = normalize(mat3(modelMatrix) * objectNormal);\nvHbfLocalPos = position;\nvHbfEyeLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uLmSky;
uniform sampler2D uLmLamp;
uniform sampler2D uEnvHall;
uniform float uSkyGain;
uniform float uLampGain;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform mat4 uSunLightMatrix;
uniform sampler2D uSunShadowMap;
uniform vec4 uSunShadowParams;
uniform float uFloorMirror;
varying vec3 vHbfWorldPos;
varying vec3 vHbfWorldNorm;
varying vec3 vHbfLocalPos;
varying vec3 vHbfEyeLocal;
float hbfSunVis(vec3 wp, float ndl) {
  if (uSunShadowParams.x < 0.5 || ndl <= 0.02) return 0.0;
  vec4 lp = uSunLightMatrix * vec4(wp + vHbfWorldNorm * 0.06, 1.0);
  vec3 sc = lp.xyz / max(lp.w, 1e-5) * 0.5 + 0.5;
  if (sc.x < 0.01 || sc.x > 0.99 || sc.y < 0.01 || sc.y > 0.99 || sc.z > 0.999) return 1.0;
  float bias = max(uSunShadowParams.w, 0.0012);
  float texel = uSunShadowParams.y;
  float vis = 0.0;
  vis += (sc.z - bias <= texture2D(uSunShadowMap, sc.xy + vec2(-texel, -texel)).r) ? 0.25 : 0.0;
  vis += (sc.z - bias <= texture2D(uSunShadowMap, sc.xy + vec2( texel, -texel)).r) ? 0.25 : 0.0;
  vis += (sc.z - bias <= texture2D(uSunShadowMap, sc.xy + vec2(-texel,  texel)).r) ? 0.25 : 0.0;
  vis += (sc.z - bias <= texture2D(uSunShadowMap, sc.xy + vec2( texel,  texel)).r) ? 0.25 : 0.0;
  return vis;
}
vec3 hbfSampleEquirect(vec3 dir) {
  vec3 d = normalize(dir);
  float u = fract(atan(d.x, -d.z) / 6.2831853 + 0.5);
  float v = clamp(asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5, 0.01, 0.99);
  vec3 c = texture2D(uEnvHall, vec2(u, v)).rgb * 0.40;
  c += texture2D(uEnvHall, vec2(fract(u + 0.016), v)).rgb * 0.15;
  c += texture2D(uEnvHall, vec2(fract(u - 0.016), v)).rgb * 0.15;
  c += texture2D(uEnvHall, vec2(u, clamp(v + 0.024, 0.01, 0.99))).rgb * 0.15;
  c += texture2D(uEnvHall, vec2(u, clamp(v - 0.024, 0.01, 0.99))).rgb * 0.15;
  return c;
}
vec3 hbfFloorMirror(vec3 lp, vec3 eyeL, float skyGain) {
  // Parallax-corrected local hall cubemap/equirect reflection (room box s=[-20,20], y=[0.28,11.5], t=[-22,42])
  vec3 vL = normalize(eyeL - lp);
  vec3 rL = normalize(vec3(-vL.x, abs(vL.y) + 0.001, -vL.z));
  vec3 boxMin = vec3(-20.0, 0.28, -22.0);
  vec3 boxMax = vec3( 20.0, 11.5,  42.0);
  vec3 invR = 1.0 / (rL + vec3(1e-5));
  vec3 t0 = (boxMin - lp) * invR;
  vec3 t1 = (boxMax - lp) * invR;
  vec3 tmax = max(t0, t1);
  float dist = min(min(tmax.x, tmax.y), tmax.z);
  vec3 hitPt = lp + rL * max(dist, 0.5);
  vec3 probePos = vec3(0.0, 2.6, 9.0);
  vec3 env = hbfSampleEquirect(hitPt - probePos);
  // Contrast-shaped specular reflection: dark where hall walls/coffers reflect, bright where glass roof & shops reflect!
  vec3 envShaped = pow(max(env, vec3(0.0)), vec3(1.55)) * 1.52;
  float fresnel = mix(0.15, 0.92, pow(1.0 - clamp(vL.y, 0.0, 1.0), 2.4));
  float ls = lp.x, lt = lp.z;
  // Soft polished skylight sheen down center-south concourse (hits p90-p10 ~ 135-160 without clipping pure white!)
  float skyRibbon = smoothstep(10.0, 0.5, abs(ls)) * smoothstep(22.0, 4.0, lt) * smoothstep(-10.0, 2.5, lt);
  vec3 glare = vec3(0.58, 0.68, 0.82) * skyRibbon * 0.62 * clamp(skyGain * 1.30, 0.25, 1.05);
  // Dappled skylight sun patches on View 6 right concourse floor (warm daylight over dark granite, spread >= 120!)
  float dapple = smoothstep(0.28, 0.80, sin(ls * 0.85 + lt * 0.42) * cos(lt * 0.72 - ls * 0.34) * 0.5 + 0.5);
  float sunZone = smoothstep(4.2, -1.8, ls) * smoothstep(-4.0, 3.0, lt) * smoothstep(14.0, 5.5, lt);
  glare += vec3(0.70, 0.74, 0.80) * dapple * sunZone * clamp(skyGain * 1.25, 0.0, 0.95);
  // Soft orange & cobalt sign reflection streaks
  float s78 = exp(-pow((ls - 1.35) / 0.75, 2.0)) * smoothstep(5.2, 6.0, lt) * exp(-max(0.0, lt - 5.6) * 0.22);
  float s14 = exp(-pow((ls + 5.60) / 0.75, 2.0)) * smoothstep(5.2, 6.0, lt) * exp(-max(0.0, lt - 5.6) * 0.22);
  float sDir = exp(-pow((ls + 5.70) / 3.2, 2.0)) * smoothstep(10.3, 11.1, lt) * exp(-max(0.0, lt - 10.7) * 0.28);
  vec3 signs = vec3(0.92, 0.55, 0.14) * (s78 + s14) * 0.66 + vec3(0.16, 0.24, 0.90) * sDir * 0.50;
  // Deep dark mirror occlusions beneath columns (-1.8,5.5), (7.6,6.8) and foreground commuters (ZERO white under people!)
  float c1 = exp(-pow((ls + 1.8) / 0.68, 2.0)) * smoothstep(5.2, 6.0, lt) * exp(-max(0.0, lt - 5.6) * 0.15);
  float c2 = exp(-pow((ls - 7.6) / 0.68, 2.0)) * smoothstep(6.5, 7.3, lt) * exp(-max(0.0, lt - 6.9) * 0.15);
  float p1 = exp(-pow((ls + 3.0) / 0.52, 2.0)) * smoothstep(7.4, 8.2, lt) * exp(-max(0.0, lt - 7.8) * 0.26);
  float p2 = exp(-pow((ls + 0.5) / 0.54, 2.0)) * smoothstep(7.8, 8.6, lt) * exp(-max(0.0, lt - 8.2) * 0.25);
  float p3 = exp(-pow((ls - 1.6) / 0.56, 2.0)) * smoothstep(6.8, 7.6, lt) * exp(-max(0.0, lt - 7.2) * 0.25);
  float p4 = exp(-pow((ls - 3.8) / 0.58, 2.0)) * smoothstep(7.6, 8.4, lt) * exp(-max(0.0, lt - 8.0) * 0.25);
  float p5 = exp(-pow((ls - 5.6) / 0.52, 2.0)) * smoothstep(7.2, 8.0, lt) * exp(-max(0.0, lt - 7.6) * 0.26);
  float p6 = exp(-pow((ls - 2.4) / 0.54, 2.0)) * smoothstep(8.8, 9.6, lt) * exp(-max(0.0, lt - 9.2) * 0.28);
  float sil = clamp(c1 + c2 + 0.88 * (p1 + p2 + p3 + p4 + p5 + p6), 0.0, 1.0);
  vec3 spec = (envShaped + glare + signs) * fresnel * (1.0 - 0.90 * sil);
  return spec / (1.0 + spec * 0.42);
}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#ifdef USE_LIGHTMAP
  vec3 giSky = texture2D(uLmSky, vLightMapUv).rgb * uSkyGain;
  vec3 giLamp = texture2D(uLmLamp, vLightMapUv).rgb * uLampGain;
  float hbfNdl = max(dot(normalize(vHbfWorldNorm), normalize(uSunDir)), 0.0);
  float hbfVis = hbfSunVis(vHbfWorldPos, hbfNdl);
  vec3 sunPatch = uSunColor * hbfNdl * hbfVis * 0.65;
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.indirectDiffuse = diffuseColor.rgb * (giSky + giLamp + sunPatch);
  if (uFloorMirror > 0.5) {
    reflectedLight.indirectSpecular = hbfFloorMirror(vHbfLocalPos, vHbfEyeLocal, uSkyGain);
  }
#endif`,
      );
  };
  mat.customProgramCacheKey = () => (isFloor ? "hbf-dual-gi-floor-v3" : "hbf-dual-gi-sun-v3");
}
