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
  // The same for faces out in the open, which the city night still lights.
  readonly uOpenSkyGain: { value: number };
  readonly uLampGain: { value: number };
  readonly uSunDir: { value: Vector3 };
  readonly uSunColor: { value: Vector3 };
  readonly uSunLightMatrix: { value: Matrix4 };
  readonly uSunShadowMap: { value: Texture };
  readonly uSunShadowParams: { value: readonly number[] };
}

/** Strength of the lamps after dark in a station with a lamp picture of its own for the night. */
const NIGHT_LAMPS = 1.9;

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
    // Soft station-hall reflection map: bright skylight vault stripes, warm walls, dark structural beams.
    if (lat > 0.24) {
      const vault = Math.sin(lon * 2.0 + 0.4) > -0.15;
      const glare = vault ? (0.86 + 0.14 * Math.pow(Math.sin(lat), 0.5)) : 0.16;
      return [glare * 0.96, glare * 0.98, glare * 1.0];
    }
    if (lat > -0.18) {
      const shop = 0.5 + 0.5 * Math.cos(lon * 2.0);
      return [0.44 + 0.44 * shop, 0.42 + 0.38 * shop, 0.44 + 0.32 * shop];
    }
    return [0.16, 0.16, 0.18];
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
    uOpenSkyGain: { value: 1.45 },
    uLampGain: { value: 1.25 },
    uSunDir: { value: new Vector3(0.4, 0.8, 0.4) },
    uSunColor: { value: new Vector3(1.0, 0.96, 0.88) },
    uSunLightMatrix: sunUniforms ? sunUniforms.sunLightMatrix : { value: new Matrix4() },
    uSunShadowMap: sunUniforms ? sunUniforms.sunShadowMap : { value: fallbackTex },
    uSunShadowParams: sunUniforms ? sunUniforms.sunShadowParams : { value: [0, 0, 0, 0] },
  };
}

/**
 * Sets the strength of a station's baked light by the hour. Where the lamp picture is of the night only (`nightLamps`),
 * the sky picture holds the whole light of the day, lamps too, at half its strength, and the other comes up as day goes.
 */
export function syncGiUniforms(gi: GiUniforms, lighting: SceneLighting, nightLamps = false): void {
  const night = lighting.glow;
  const [gr, gg, gb] = lighting.gain;
  const dayLevel = Math.max(0.08, (gr + gg + gb) / 3);
  const day = (1 - night) * dayLevel;
  gi.uSkyGain.value = nightLamps ? day * 2.48 : Math.max(0.16, day * 1.24);
  gi.uOpenSkyGain.value = Math.max(nightLamps ? 0.84 : 0.42, gi.uSkyGain.value);
  gi.uLampGain.value = nightLamps ? Math.max(0, 1 - day) * NIGHT_LAMPS : 1.04 + night * 0.56;
  const s = lighting.sun;
  if (s && s.elevation > 0.5) {
    gi.uSunDir.value.set(s.direction[0], s.direction[1], s.direction[2]).normalize();
    gi.uSunColor.value.set(s.color[0] * s.exposure, s.color[1] * s.exposure, s.color[2] * s.exposure);
  } else {
    gi.uSunColor.value.set(0, 0, 0);
  }
}

export function applyDualLightmapShader(mat: MeshStandardMaterial, gi: GiUniforms, open = false): void {
  mat.lightMap = gi.uLmSky.value;
  mat.lightMapIntensity = 1.0;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uLmSky"] = gi.uLmSky;
    shader.uniforms["uLmLamp"] = gi.uLmLamp;
    shader.uniforms["uSkyGain"] = open ? gi.uOpenSkyGain : gi.uSkyGain;
    shader.uniforms["uLampGain"] = gi.uLampGain;
    shader.uniforms["uSunDir"] = gi.uSunDir;
    shader.uniforms["uSunColor"] = gi.uSunColor;
    shader.uniforms["uSunLightMatrix"] = gi.uSunLightMatrix;
    shader.uniforms["uSunShadowMap"] = gi.uSunShadowMap;
    shader.uniforms["uSunShadowParams"] = gi.uSunShadowParams;

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLmWorldPos;\nvarying vec3 vLmWorldNorm;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvLmWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLmWorldNorm = normalize(mat3(modelMatrix) * objectNormal);",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
#define SUN_GLARE ${open ? "1.0" : "0.0"}
uniform sampler2D uLmSky;
uniform sampler2D uLmLamp;
uniform float uSkyGain;
uniform float uLampGain;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform mat4 uSunLightMatrix;
uniform sampler2D uSunShadowMap;
uniform vec4 uSunShadowParams;
varying vec3 vLmWorldPos;
varying vec3 vLmWorldNorm;
float lmSunVis(vec3 wp, float ndl) {
  if (uSunShadowParams.x < 0.5 || ndl <= 0.02) return 0.0;
  vec4 lp = uSunLightMatrix * vec4(wp + vLmWorldNorm * 0.06, 1.0);
  vec3 sc = lp.xyz / max(lp.w, 1e-5) * 0.5 + 0.5;
  if (sc.x < 0.01 || sc.x > 0.99 || sc.y < 0.01 || sc.y > 0.99 || sc.z > 0.999) return 1.0;
  float bias = max(uSunShadowParams.w, 0.0012);
  float texel = uSunShadowParams.y;
  // Sixteen taps weighed by their share of a three texel square, so the edge of a sun patch runs smooth.
  vec2 at = sc.xy / texel - 0.5, cell = floor(at), part = at - cell;
  vec4 wx = vec4(1.0 - part.x, 1.0, 1.0, part.x), wy = vec4(1.0 - part.y, 1.0, 1.0, part.y);
  float vis = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 tap = (cell + vec2(float(x), float(y)) - 0.5) * texel;
    if (sc.z - bias <= texture2D(uSunShadowMap, tap).r) vis += wx[x] * wy[y];
  }
  return vis / 9.0;
}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#ifdef USE_LIGHTMAP
  vec3 giSky = texture2D(uLmSky, vLightMapUv).rgb * uSkyGain;
  vec3 giLamp = texture2D(uLmLamp, vLightMapUv).rgb * uLampGain;
  float lmNdl = max(dot(normalize(vLmWorldNorm), normalize(uSunDir)), 0.0);
  float lmVis = lmSunVis(vLmWorldPos, lmNdl);
  vec3 sunPatch = uSunColor * lmNdl * lmVis * 0.65;
  reflectedLight.directDiffuse = vec3(0.0);
  // No bare sun shines on the floor of a hall: its glare would grow with every minute the sun sinks. Outside, the shadow map tells.
  reflectedLight.directSpecular *= SUN_GLARE * lmVis;
  reflectedLight.indirectDiffuse = diffuseColor.rgb * (giSky + giLamp + sunPatch);
#endif`,
      );
  };
  mat.customProgramCacheKey = () => `landmark-dual-gi-sun-v3-${open ? "open" : "hall"}`;
}

// The lamplight in dusty roof glass after dusk, seen from the street side and from below.
const NIGHT_ROOF_ABOVE = "vec3(0.150, 0.108, 0.062)", NIGHT_ROOF_BELOW = "vec3(0.034, 0.028, 0.020)";

/**
 * Roof glass glows with the sky for whoever stands under it, and only a trace of that shows from above, its front.
 * After dusk (`night`, 0 to 1) it glows softly outwards with the lamps of the hall.
 */
export function applySkylightShader(mat: MeshStandardMaterial, night: { value: number }): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uNight"] = night;
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uNight;");
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\nif (gl_FrontFacing) totalEmissiveRadiance *= 0.3;\n" +
      `totalEmissiveRadiance += uNight * (gl_FrontFacing ? ${NIGHT_ROOF_ABOVE} : ${NIGHT_ROOF_BELOW});`,
    );
  };
  mat.customProgramCacheKey = () => "landmark-skylight-v2";
}
