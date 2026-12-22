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
    // (lat 0.08..0.38 = exact reflection angle from 1. OG gallery!) broken by soft dark vertical column/crowd silhouettes!
    const colSil = Math.abs(Math.sin(lon * 3.0 + 0.6)) > 0.84;
    if (lat > 0.26) {
      const vault = Math.sin(lon * 2.0 + 0.4) > -0.25;
      const glare = colSil ? 0.14 : vault ? (0.76 + 0.18 * Math.pow(Math.sin(lat), 0.5)) : 0.24;
      return [glare * 0.86, glare * 0.93, glare * 1.0];
    }
    if (lat > 0.03) {
      if (colSil) return [0.09, 0.10, 0.13];
      const shop = 0.5 + 0.5 * Math.cos(lon * 2.0 + 0.2);
      return [0.46 + 0.34 * shop, 0.52 + 0.34 * shop, 0.62 + 0.34 * shop];
    }
    return [0.10, 0.11, 0.14];
  });
}

export function createGiUniforms(lmSkyTex: Texture, lmLampTex: Texture, sunUniforms?: SunShadowUniforms): GiUniforms {
  lmSkyTex.channel = 1;
  lmLampTex.channel = 1;
  const fallbackTex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  fallbackTex.needsUpdate = true;
  return {
    uLmSky: { value: lmSkyTex },
    uLmLamp: { value: lmLampTex },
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
  if (mode === "tief") {
    // Deep subterranean Tiefbahnhof: ZERO sky light, steady bright overhead LED bounce!
    gi.uSkyGain.value = 0.0;
    gi.uLampGain.value = 1.38;
    gi.uSunColor.value.set(0, 0, 0);
    return;
  }
  const night = lighting.glow;
  const [gr, gg, gb] = lighting.gain;
  const dayLevel = Math.max(0.08, (gr + gg + gb) / 3);
  const skyScale = mode === "upper" ? 1.42 : 0.94;
  const lampBase = mode === "upper" ? 0.85 : 0.82;
  gi.uSkyGain.value = Math.max(0.04, (1 - night) * dayLevel * skyScale);
  gi.uLampGain.value = lampBase + night * 0.52;
  const s = lighting.sun;
  if (s && s.elevation > 0.5) {
    gi.uSunDir.value.set(s.direction[0], s.direction[1], s.direction[2]).normalize();
    const sunMult = mode === "hall" ? 0.55 : 1.0;
    gi.uSunColor.value.set(s.color[0] * s.exposure * sunMult, s.color[1] * s.exposure * sunMult, s.color[2] * s.exposure * sunMult);
  } else {
    gi.uSunColor.value.set(0, 0, 0);
  }
}

export function applyDualLightmapShader(mat: MeshStandardMaterial, gi: GiUniforms): void {
  mat.lightMap = gi.uLmSky.value;
  mat.lightMapIntensity = 1.0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uLmSky"] = gi.uLmSky;
    shader.uniforms["uLmLamp"] = gi.uLmLamp;
    shader.uniforms["uSkyGain"] = gi.uSkyGain;
    shader.uniforms["uLampGain"] = gi.uLampGain;
    shader.uniforms["uSunDir"] = gi.uSunDir;
    shader.uniforms["uSunColor"] = gi.uSunColor;
    shader.uniforms["uSunLightMatrix"] = gi.uSunLightMatrix;
    shader.uniforms["uSunShadowMap"] = gi.uSunShadowMap;
    shader.uniforms["uSunShadowParams"] = gi.uSunShadowParams;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHbfWorldPos;\nvarying vec3 vHbfWorldNorm;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvHbfWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHbfWorldNorm = normalize(mat3(modelMatrix) * objectNormal);",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uLmSky;
uniform sampler2D uLmLamp;
uniform float uSkyGain;
uniform float uLampGain;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform mat4 uSunLightMatrix;
uniform sampler2D uSunShadowMap;
uniform vec4 uSunShadowParams;
varying vec3 vHbfWorldPos;
varying vec3 vHbfWorldNorm;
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
#endif`,
      );
  };
  mat.customProgramCacheKey = () => "hbf-dual-gi-sun-v1";
}
