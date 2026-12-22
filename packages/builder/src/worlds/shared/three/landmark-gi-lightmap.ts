// Physically matched Cycles-to-Three.js GI lightmap, parallax-corrected floor reflection,
// dark teal site-mirroring glass, and unified AgX exposure (-0.52 = 0.6974 linear) shaders.
import {
  DataTexture, EquirectangularReflectionMapping, LinearFilter, Matrix4, PMREMGenerator,
  UnsignedByteType, Vector3, type MeshStandardMaterial, type Texture, type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import type { SceneLighting } from "./scene-frame.ts";
import type { SunShadowPass } from "./sun-shadow-pass.ts";

export type SunShadowUniforms = Pick<SunShadowPass["uniforms"], "sunLightMatrix" | "sunShadowMap" | "sunShadowParams">;

// Exact unified exposure matching Blender Cycles ground truth (-0.52 EV = 2^-0.52 = 0.6974 linear).
export const HBF_EXPOSURE = 0.6974;
// Lightmap and equirectangular probe linear headroom encoded during Cycles bake (1/4 scale -> *4 decode).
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
  readonly uSkyGain: { value: number };
  readonly uLampGain: { value: number };
  readonly uPassMode: { value: number };
  readonly uSunDir: { value: Vector3 };
  readonly uSunColor: { value: Vector3 };
  readonly uSunLightMatrix: { value: Matrix4 };
  readonly uSunShadowMap: { value: Texture };
  readonly uSunShadowParams: { value: readonly number[] };
}

const AGX_GLSL = `
vec3 hbfAgxContrast(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 hbfAgxSrgb(vec3 lin) {
  const mat3 inset = mat3(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 outset = mat3(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116
  );
  vec3 v = inset * max(lin * ${HBF_EXPOSURE.toFixed(4)}, vec3(0.0));
  v = clamp(log2(max(v, vec3(1e-6))), -12.47393, 4.026069);
  v = (v + 12.47393) / 16.5;
  v = hbfAgxContrast(v);
  v = clamp(outset * v, vec3(0.0), vec3(1.0));
  return clamp(pow(v, vec3(1.12)), vec3(0.0), vec3(1.0));
}
vec2 hbfDirToEquirectUv(vec3 dir) {
  vec3 d = normalize(dir);
  float u = fract(atan(d.x, -d.z) / 6.2831853 + 0.5);
  // GLTF textures have flipY=false: row 0 (v=0) is sky (+Y), row H (v=1) is ground (-Y).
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
): GiUniforms {
  lmSkyTex.channel = 1;
  lmLampTex.channel = 1;
  const fallbackTex = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  fallbackTex.needsUpdate = true;
  return {
    uLmSky: { value: lmSkyTex },
    uLmLamp: { value: lmLampTex },
    uEnvHall: { value: envHallTex ?? fallbackTex },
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
    gi.uLampGain.value = 1.0;
    gi.uSunColor.value.set(0, 0, 0);
    return;
  }
  const night = lighting.glow;
  const [gr, gg, gb] = lighting.gain;
  const dayLevel = Math.max(0.04, Math.min(1.0, (gr + gg + gb) / 3));
  // Exact 1.0 at midday so diffuse matches Cycles ground truth 1:1, scaling cleanly with time of day!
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
uniform float uSkyGain;
uniform float uLampGain;
uniform float uPassMode;
uniform float uFloorMirror;
varying vec3 vHbfLocalPos;
varying vec3 vHbfEyeLocal;
varying vec3 vHbfLocalNorm;
${AGX_GLSL}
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
vec3 hbfParallaxFloorGloss(vec3 lp, vec3 eyeL, float skyGain) {
  // True parallax-corrected local hall room-box reflection (roughness ~0.20, zero fake light blobs!)
  vec3 vL = normalize(eyeL - lp);
  vec3 rL = normalize(vec3(-vL.x, abs(vL.y) + 0.001, -vL.z));
  vec3 boxMin = vec3(-20.0, 0.28, -24.0);
  vec3 boxMax = vec3( 20.0, 14.5,  46.0);
  vec3 invR = 1.0 / (rL + vec3(1e-5));
  vec3 tmax = max((boxMin - lp) * invR, (boxMax - lp) * invR);
  float dist = max(min(min(tmax.x, tmax.y), tmax.z), 0.5);
  vec3 hitPt = lp + rL * dist;
  vec3 probePos = vec3(0.0, 2.6, 9.0);
  vec3 envLin = hbfSampleEnvRough(uEnvHall, hitPt - probePos, 0.006) * mix(0.28, 1.0, clamp(skyGain, 0.0, 1.0));
  // Preserve true high-contrast HDR reflection of bright skylight/shops over dark columns & coffers (zero fake blobs!)
  envLin = pow(max(envLin, vec3(0.0)), vec3(1.65)) * 4.8;
  // Polished granite dielectric Fresnel (roughness ~0.20, stronger at flat grazing angles!)
  float ndv = clamp(vL.y, 0.0, 1.0);
  float fresnel = 0.14 + 0.84 * pow(1.0 - ndv, 2.5);
  return envLin * fresnel;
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
    specOut = hbfParallaxFloorGloss(vHbfLocalPos, vHbfEyeLocal, uSkyGain);
  } else {
    float ndv = clamp(abs(dot(normalize(vHbfLocalNorm), normalize(vHbfEyeLocal - vHbfLocalPos))), 0.0, 1.0);
    float specAmt = (1.0 - roughnessFactor) * (1.0 - roughnessFactor) * (0.04 + 0.36 * pow(1.0 - ndv, 4.0));
    specOut = hbfSampleEnvRough(uEnvHall, reflect(-normalize(vHbfEyeLocal - vHbfLocalPos), normalize(vHbfLocalNorm)), 0.035) * specAmt * mix(0.3, 1.0, uSkyGain);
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
      .replace("#include <colorspace_fragment>", "gl_FragColor.rgb = hbfAgxSrgb(gl_FragColor.rgb);");
  };
  mat.customProgramCacheKey = () => (isFloor ? "hbf-gi-agx-floor-v4" : "hbf-gi-agx-v4");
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
${AGX_GLSL}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
  vec3 vL = normalize(vHbfEyeLocal - vHbfLocalPos);
  vec3 nL = normalize(vHbfLocalNorm);
  if (!gl_FrontFacing) nL = -nL;
  // Subtle cable-stayed glass pane pillowing per 2.0m x 2.2m mullion bay (realistic architectural sky/building reflection!)
  vec2 paneCell = floor(vec2(vHbfLocalPos.x * 0.5, vHbfLocalPos.y / 2.2));
  vec2 paneJitter = sin(paneCell * vec2(12.7, 31.3) + vec2(0.4, 1.9)) * 0.028;
  vec3 nPane = normalize(nL + vec3(paneJitter.x, paneJitter.y, 0.0));
  vec3 rL = reflect(-vL, nPane);
  // Sample real 512x256 Cycles Washingtonplatz panorama directly along reflected ray (bright sky above dark opposite houses!)
  vec3 envRaw = texture2D(uEnvSite, hbfDirToEquirectUv(rL)).rgb * ${LM_RANGE.toFixed(1)} * mix(0.22, 1.0, clamp(uSkyGain, 0.0, 1.0));
  vec3 envLin = pow(max(envRaw, vec3(0.0)), vec3(1.85)) * 3.4;
  float ndv = clamp(abs(dot(nL, vL)), 0.0, 1.0);
  // Dark teal architectural low-E glass reflecting real sky & opposite houses (~55-95% Fresnel mirror, ZERO flat blue!)
  float fresnel = ${isPortalOut ? "0.52 + 0.46 * pow(1.0 - ndv, 2.2)" : "0.48 + 0.50 * pow(1.0 - ndv, 2.2)"};
  vec3 glassDiff = vec3(0.004, 0.022, 0.030) * mix(0.2, 1.0, clamp(uSkyGain, 0.0, 1.0));
  vec3 glassRefl = envLin * vec3(0.62, 0.96, 1.08) * fresnel;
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
  float gF = ${isPortalOut ? "0.46 + 0.52 * pow(1.0 - gNdv, 2.4)" : "0.42 + 0.56 * pow(1.0 - gNdv, 2.4)"};
  gl_FragColor.a = uPassMode > 1.5 ? clamp(gF + 0.25, 0.55, 0.96) : clamp(${isPortalOut ? "0.48" : "0.58"} + gF * 0.40, 0.52, 0.94);
  gl_FragColor.rgb = hbfAgxSrgb(gl_FragColor.rgb);`,
      );
  };
  mat.customProgramCacheKey = () => (isPortalOut ? "hbf-glass-portal-agx-v4" : "hbf-glass-curtain-agx-v4");
}

export function applyAgxExposureShader(mat: MeshStandardMaterial, uPassMode: { value: number }, isEmissiveOnly = false): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uPassMode"] = uPassMode;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform float uPassMode;\n${AGX_GLSL}`)
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
  if (uPassMode > 1.5) {
    gl_FragColor.rgb = ${isEmissiveOnly ? "vec3(0.0)" : "reflectedLight.directSpecular + reflectedLight.indirectSpecular"};
  } else if (uPassMode > 0.5) {
    gl_FragColor.rgb = ${isEmissiveOnly ? "vec3(0.0)" : "reflectedLight.directDiffuse + reflectedLight.indirectDiffuse"};
  }`,
      )
      .replace("#include <colorspace_fragment>", "gl_FragColor.rgb = hbfAgxSrgb(gl_FragColor.rgb);");
  };
  mat.customProgramCacheKey = () => (isEmissiveOnly ? "hbf-agx-emissive-v4" : "hbf-agx-std-v4");
}
