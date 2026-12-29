// Dual Cycles Global Illumination lightmap carrier extractor and shader hook for the Doral scene.
// Matches feat/station-places-cities landmark-gi-lightmap.ts: extracts __LmSky + __LmLamp carrier
// quads from baked GLBs and replaces flat diffuse lighting with Cycles path-traced sky + lamp GI,
// plus per-vertex Cycles GI (COLOR_0) for finished botanical palms and grass tufts.
import {
  Mesh, MeshStandardMaterial, type Object3D, type Texture,
} from "three";
import { DORAL_FILM_GLSL, doralNight } from "./doral-film-tone.ts";

export interface DoralGiPair {
  readonly lmSky: Texture;
  readonly lmLamp: Texture;
}

export interface DoralGiUniforms {
  readonly skyGain: { value: number };
  readonly lampGain: { value: number };
  readonly plantGain: { value: number };
}

/** Extracts hidden __LmSky and __LmLamp carrier textures embedded in a Cycles-baked GLB. */
export function extractDoralGiCarrier(root: Object3D): DoralGiPair | null {
  let lmSky: Texture | null = null;
  let lmLamp: Texture | null = null;
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof MeshStandardMaterial) || !mat.map) continue;
      if (mat.name.includes("__LmSky")) {
        lmSky = mat.map;
        lmSky.channel = 1;
        obj.visible = false;
      } else if (mat.name.includes("__LmLamp")) {
        lmLamp = mat.map;
        lmLamp.channel = 1;
        obj.visible = false;
      }
    }
  });
  return lmSky && lmLamp ? { lmSky, lmLamp } : null;
}

/** Updates Cycles GI gains across day, soft evening, and night hours without re-baking. */
export function syncDoralGiUniforms(gi: DoralGiUniforms, sunStrength: number, nightGlow: number): void {
  // Compensate AgX exposure (0.28 + 0.86*sunStrength) so soft evening (~17:00) matches Cycles ground truth 1-to-1!
  const expComp = 1.0 / Math.max(0.45, 0.28 + 0.86 * sunStrength);
  doralNight.value = nightGlow;
  const nightFade = 1.0 - nightGlow * 0.82;
  gi.skyGain.value = 1.12 * expComp * nightFade;
  gi.lampGain.value = (0.95 + nightGlow * 2.00) * expComp;
  gi.plantGain.value = 1.08 * expComp * (1.0 - nightGlow * 0.74);
}

/** GLSL uniform declarations for Cycles Dual GI Lightmap + per-vertex plant lighting. */
export const DORAL_GI_UNIFORM_DECLS = `
uniform sampler2D uDoralLmSky;
uniform sampler2D uDoralLmLamp;
uniform float uDoralSkyGain;
uniform float uDoralLampGain;
uniform float uDoralPlantGain;
`;

/** Exact Three.js AgX approximation + IEC 61966-2-1 sRGB encode for offscreen RenderTargets. */
export const DORAL_AGX_SRGB_GLSL = `
${DORAL_FILM_GLSL}
vec3 doralAgxContrast(vec3 v) {
  vec3 v2 = v * v;
  vec3 v4 = v2 * v2;
  return + 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
}
vec3 doralAgx(vec3 c) {
  const mat3 agxIn = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agxOut = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  c = agxIn * max(c, vec3(0.0));
  c = clamp(log2(max(c, vec3(1e-6))), -12.47393, 4.026069);
  c = (c + 12.47393) / 16.5;
  c = doralAgxContrast(c);
  c = max(agxOut * c, vec3(0.0));
  c = clamp(pow(c, vec3(2.12)), vec3(0.0), vec3(1.0));
  float agxY = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return clamp(mix(vec3(agxY), c, 1.26), vec3(0.0), vec3(1.0));
}
float doralHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float doralNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(doralHash(i), doralHash(i + vec2(1.0, 0.0)), f.x),
             mix(doralHash(i + vec2(0.0, 1.0)), doralHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

// Car paint mirrors a pale evening sky in the photos, so sky light on it keeps its strength and loses its blue.
export const GREY_REFLECTION = `#include <lights_fragment_end>
  const vec3 greyOf = vec3(0.2126, 0.7152, 0.0722);
  reflectedLight.indirectSpecular = material.specularColorBlended / max(dot(material.specularColorBlended, greyOf), 0.001) * dot(reflectedLight.indirectSpecular, greyOf);
  reflectedLight.indirectDiffuse = diffuseColor.rgb * dot(reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.001)), greyOf);
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect = vec3(dot(clearcoatSpecularIndirect, greyOf));
  #endif`;

/** Replaces Three.js flat diffuse lighting with Cycles path-traced Dual GI Lightmap or Vertex GI. */
export function injectDoralGiLighting(frag: string, useLightmap: boolean, useVertexGi: boolean, lampColour = 1): string {
  if (useLightmap) {
    return frag.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
#ifdef USE_LIGHTMAP
  vec3 dGiSky = texture2D(uDoralLmSky, vLightMapUv).rgb * uDoralSkyGain;
  vec3 dGiLamp = texture2D(uDoralLmLamp, vLightMapUv).rgb * uDoralLampGain;
  dGiLamp = mix(vec3(dot(dGiLamp, vec3(0.2126, 0.7152, 0.0722))), dGiLamp, ${lampColour.toFixed(2)});
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.indirectDiffuse = diffuseColor.rgb * (dGiSky + dGiLamp);
  reflectedLight.directSpecular *= 0.22;
#endif`,
    );
  }
  if (useVertexGi) {
    return frag.replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.indirectDiffuse = diffuseColor.rgb * uDoralPlantGain;
  reflectedLight.directSpecular *= 0.18;`,
    );
  }
  return frag;
}
