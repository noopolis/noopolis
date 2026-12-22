// Physically matched Cycles-to-Three.js GI lightmap, high-contrast dark polished granite reflections,
// dark clear sky/house-mirroring glass, live city-sun skylight patches, and hue-preserving filmic tone mapping.
import {
  DataTexture, EquirectangularReflectionMapping, LinearFilter, Matrix4, PMREMGenerator,
  UnsignedByteType, Vector3, type MeshStandardMaterial, type Texture, type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import type { SceneLighting } from "./scene-frame.ts";
import type { SunShadowPass } from "./sun-shadow-pass.ts";

export type SunShadowUniforms = Pick<SunShadowPass["uniforms"], "sunLightMatrix" | "sunShadowMap" | "sunShadowParams">;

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
  float desat = smoothstep(1.2, 4.5, m) * 0.42;
  float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = mix(mapped, vec3(luma), desat);
  return pow(clamp(mapped, vec3(0.0), vec3(1.0)), vec3(1.0 / 2.2));
}
vec2 hbfDirToEquirectUv(vec3 dir) {
  vec3 d = normalize(dir);
  float u = fract(atan(d.x, -d.z) / 6.2831853 + 0.5);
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
    uLmSky: { value: lmSkyTex }, uLmLamp: { value: lmLampTex },
    uEnvHall: { value: envHallTex ?? fallbackTex }, uEnvSite: { value: envSiteTex ?? envHallTex ?? fallbackTex },
    uSkyGain: { value: 1.0 }, uLampGain: { value: 1.0 }, uPassMode: { value: readHbfPassMode() },
    uSunDir: { value: new Vector3(0.42, 0.72, 0.55) }, uSunColor: { value: new Vector3(0.95, 0.84, 0.68) },
    uSunLightMatrix: sunUniforms ? sunUniforms.sunLightMatrix : { value: new Matrix4() },
    uSunShadowMap: sunUniforms ? sunUniforms.sunShadowMap : { value: fallbackTex },
    uSunShadowParams: sunUniforms ? sunUniforms.sunShadowParams : { value: [0, 0, 0, 0] },
  };
}

export function syncGiUniforms(gi: GiUniforms, lighting: SceneLighting, mode: "hall" | "upper" | "tief" = "hall"): void {
  if (mode === "tief") {
    gi.uSkyGain.value = 0.0; gi.uLampGain.value = 0.46; gi.uSunColor.value.set(0, 0, 0);
    return;
  }
  const night = lighting.glow;
  const [gr, gg, gb] = lighting.gain;
  const dayLevel = Math.max(0.04, Math.min(1.0, (gr + gg + gb) / 3));
  if (mode === "upper") {
    gi.uSkyGain.value = Math.max(0.02, (1 - night) * dayLevel * 0.58);
    gi.uLampGain.value = 0.16 + night * 0.85;
  } else {
    gi.uSkyGain.value = Math.max(0.02, (1 - night) * dayLevel * 0.54);
    gi.uLampGain.value = 0.14 + night * 0.58;
  }
  const s = lighting.sun;
  if (s && s.elevation > 0.05 && night < 0.85) {
    gi.uSunDir.value.set(s.direction[0], s.direction[1], s.direction[2]).normalize();
    const warm = (1 - night) * Math.min(1.15, s.exposure * 0.85);
    gi.uSunColor.value.set(s.color[0] * warm * 1.18, s.color[1] * warm * 0.98, s.color[2] * warm * 0.74);
  } else {
    gi.uSunColor.value.set(0, 0, 0);
  }
}

export function applyDualLightmapShader(mat: MeshStandardMaterial, gi: GiUniforms, isFloor = false): void {
  mat.lightMap = gi.uLmSky.value;
  mat.lightMapIntensity = 1.0;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uLmSky: gi.uLmSky, uLmLamp: gi.uLmLamp, uEnvHall: gi.uEnvHall, uEnvSite: gi.uEnvSite,
      uSkyGain: gi.uSkyGain, uLampGain: gi.uLampGain, uPassMode: gi.uPassMode,
      uSunDir: gi.uSunDir, uSunColor: gi.uSunColor, uFloorMirror: { value: isFloor ? 1.0 : 0.0 },
    });

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHbfLocalPos;\nvarying vec3 vHbfEyeLocal;\nvarying vec3 vHbfLocalNorm;\nvarying vec3 vHbfWorldNorm;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvHbfLocalPos = position;\nvHbfLocalNorm = normalize(objectNormal);\nvHbfWorldNorm = normalize(mat3(modelMatrix) * objectNormal);\nvHbfEyeLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;",
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uLmSky;
uniform sampler2D uLmLamp;
uniform sampler2D uEnvHall;
uniform sampler2D uEnvSite;
uniform float uSkyGain, uLampGain, uPassMode, uFloorMirror;
uniform vec3 uSunDir, uSunColor;
varying vec3 vHbfLocalPos, vHbfEyeLocal, vHbfLocalNorm, vHbfWorldNorm;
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
  vec2 f = abs(fract(p / 1.2) - 0.5) * 2.0;
  return 1.0 - max(smoothstep(0.96, 0.994, f.x), smoothstep(0.96, 0.994, f.y)) * 0.44;
}
vec3 hbfCitySunPatch(vec3 lp, vec3 wn, vec3 sunDir, vec3 sunCol) {
  float ndl = max(dot(normalize(wn), normalize(sunDir)), 0.0);
  if (ndl <= 0.02 || (sunCol.r + sunCol.g + sunCol.b) < 0.01) return vec3(0.0);
  float tRoof = max(0.0, (22.0 - lp.y) / max(sunDir.y, 0.22));
  vec2 roofHit = lp.xz + sunDir.xz * tRoof;
  float archBar = smoothstep(0.16, 0.28, abs(fract(roofHit.y / 5.4) - 0.5));
  float purlinBar = smoothstep(0.14, 0.26, abs(fract(roofHit.x / 2.2) - 0.5));
  float mainSpan = smoothstep(-15.0, -6.0, lp.z) * smoothstep(24.0, 12.0, lp.z);
  float southSpan = smoothstep(42.0, 52.0, lp.z) * smoothstep(80.0, 70.0, lp.z);
  float hallOpen = smoothstep(14.0, 6.5, abs(lp.x)) * clamp(mainSpan + southSpan, 0.0, 1.0);
  float zone = clamp(max(hallOpen, smoothstep(7.0, 10.5, lp.y)), 0.0, 1.0);
  return sunCol * vec3(1.38, 1.06, 0.68) * ndl * archBar * purlinBar * zone * 1.15;
}
vec3 hbfParallaxFloorGloss(vec3 lp, vec3 eyeL, float skyGain, float lampGain) {
  vec3 vL = normalize(eyeL - lp);
  vec3 rL = normalize(vec3(-vL.x, abs(vL.y) + 0.001, -vL.z));
  vec3 invR = 1.0 / (rL + vec3(1e-5));
  vec3 tmax = max((vec3(-20.0, 0.28, -24.0) - lp) * invR, (vec3(20.0, 14.5, 80.0) - lp) * invR);
  vec3 hitPt = lp + rL * max(min(min(tmax.x, tmax.y), tmax.z), 0.5);
  vec3 envHall = hbfSampleEnvRough(uEnvHall, hitPt - vec3(0.0, 2.6, 9.0), 0.011);
  float day = clamp(skyGain, 0.0, 1.0);
  float reflScale = mix(clamp(lampGain * 0.26, 0.18, 0.55), 1.0, day);
  // Neutralize chroma shift so polished granite reflections never turn violet or purple.
  float hallLuma = dot(envHall, vec3(0.2126, 0.7152, 0.0722));
  envHall = mix(vec3(hallLuma), envHall, 0.24);
  if (envHall.b > envHall.g) envHall.r = min(envHall.r, envHall.g * 0.94);
  vec3 tint = mix(vec3(1.04, 0.96, 0.86), vec3(0.97, 0.99, 1.02), day);
  envHall = pow(max(envHall * tint * reflScale, vec3(0.0)), vec3(1.55)) * 3.8;
  float skyMirror = smoothstep(10.5, 2.5, abs(hitPt.x)) * smoothstep(2.0, 13.0, hitPt.y) * (0.45 + 0.55 * smoothstep(0.15, 0.40, abs(fract(hitPt.z / 5.5) - 0.5)));
  envHall += mix(vec3(0.45, 0.38, 0.28), vec3(1.15, 1.26, 1.38), day) * skyMirror * reflScale * 0.45;
  // South entrance floor reflects cool neutral daylight through glass portal panes and dark steel mullions.
  float tPort = max(0.2, (80.0 - lp.z) / max(rL.z, 0.08));
  vec2 portHit = vec2(lp.x + rL.x * tPort, lp.y + rL.y * tPort);
  float pMullX = smoothstep(0.09, 0.22, abs(fract(portHit.x / 2.2) - 0.5));
  float pMullY = smoothstep(0.10, 0.24, abs(fract(portHit.y / 2.4) - 0.5));
  float pWall = smoothstep(19.5, 14.5, abs(portHit.x)) * smoothstep(1.8, 5.2, portHit.y) * smoothstep(21.0, 15.0, portHit.y);
  vec3 envPortal = mix(vec3(0.030, 0.038, 0.046), vec3(1.18, 1.52, 1.74), pWall * pMullX * pMullY) * day + vec3(0.16, 0.14, 0.11) * (1.0 - day);
  vec3 envLin = mix(envHall, envPortal, smoothstep(30.0, 54.0, lp.z));
  float c1 = exp(-pow((lp.x + 1.8) / 0.72, 2.0)) * smoothstep(4.8, 5.8, lp.z) * exp(-max(0.0, lp.z - 5.5) * 0.14);
  float c2 = exp(-pow((lp.x - 7.6) / 0.72, 2.0)) * smoothstep(6.2, 7.2, lp.z) * exp(-max(0.0, lp.z - 6.8) * 0.14);
  float occ = 1.0 - clamp(c1 + c2, 0.0, 0.80);
  float fresnel = 0.08 + 0.72 * pow(1.0 - clamp(vL.y, 0.0, 1.0), 2.2);
  // By day the dark stone mirrors a third of the bright hall; at night the lamps' reflections carry its light.
  float dayGloss = mix(1.0, 0.33, smoothstep(0.0, 0.5, skyGain));
  return envLin * fresnel * hbfSlabJointMask(lp.xz) * occ * dayGloss;
}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#ifdef USE_LIGHTMAP
  vec3 giIrr = (texture2D(uLmSky, vLightMapUv).rgb * uSkyGain + texture2D(uLmLamp, vLightMapUv).rgb * uLampGain) * ${LM_RANGE.toFixed(1)};
  vec3 sunPatch = hbfCitySunPatch(vHbfLocalPos, vHbfWorldNorm, uSunDir, uSunColor);
  vec3 diffOut = diffuseColor.rgb * (giIrr + sunPatch);
  vec3 specOut = vec3(0.0);
  if (uFloorMirror > 0.5) {
    float joint = hbfSlabJointMask(vHbfLocalPos.xz);
    diffOut = diffuseColor.rgb * (giIrr * vec3(0.42, 0.44, 0.48) + sunPatch * 0.90) * joint;
    specOut = hbfParallaxFloorGloss(vHbfLocalPos, vHbfEyeLocal, uSkyGain, uLampGain);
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
  mat.customProgramCacheKey = () => (isFloor ? "hbf-gi-filmic-floor-v9" : "hbf-gi-filmic-v8");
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
uniform float uPassMode, uSkyGain;
varying vec3 vHbfLocalPos, vHbfEyeLocal, vHbfLocalNorm;
${FILMIC_GLSL}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
  vec3 vL = normalize(vHbfEyeLocal - vHbfLocalPos);
  vec3 nL = normalize(vHbfLocalNorm);
  if (!gl_FrontFacing) nL = -nL;
  vec2 paneCell = floor(vec2(vHbfLocalPos.x * 0.5, vHbfLocalPos.y / 2.2));
  vec2 paneJitter = sin(paneCell * vec2(12.7, 31.3) + vec2(0.4, 1.9)) * 0.028;
  vec3 nPane = normalize(nL + vec3(paneJitter.x, paneJitter.y, 0.0));
  vec3 rL = reflect(-vL, nPane);
  vec3 sampleDir = ${isPortalOut ? "rL" : "normalize(rL + vec3(0.0, 0.14, 0.0))"};
  float day = mix(0.20, 1.0, clamp(uSkyGain, 0.0, 1.0));
  vec3 envRaw = texture2D(uEnvSite, hbfDirToEquirectUv(sampleDir)).rgb * ${LM_RANGE.toFixed(1)} * day;
  // Architectural reflection contrast: dark opposite Washingtonplatz building shadow vs bright cyan sky.
  float oppTower = smoothstep(5.5, -1.5, vHbfLocalPos.x + (vHbfLocalPos.y - 8.0) * 0.35) * smoothstep(17.5, 11.0, vHbfLocalPos.y);
  float oppBand = 0.25 + 0.75 * smoothstep(0.15, 0.45, abs(fract(vHbfLocalPos.y / 2.6) - 0.5));
  float canopyShade = smoothstep(14.0, 18.8, vHbfLocalPos.y) * smoothstep(16.0, 2.0, abs(vHbfLocalPos.x)) * 0.55;
  float darkReflMask = ${isPortalOut ? "clamp(oppTower * 0.88 * oppBand + canopyShade, 0.0, 0.92)" : "0.0"};
  float mullion = 1.0 - max(smoothstep(0.92, 0.985, abs(fract(vHbfLocalPos.x * 0.5) - 0.5) * 2.0), smoothstep(0.92, 0.985, abs(fract(vHbfLocalPos.y / 2.2) - 0.5) * 2.0)) * 0.78;
  vec3 skyRefl = ${isPortalOut ? "pow(max(envRaw, vec3(0.0)), vec3(1.55)) * 5.2" : "pow(max(envRaw, vec3(0.0)), vec3(1.30)) * 2.2"};
  vec3 envLin = mix(skyRefl, vec3(0.012, 0.032, 0.042) * day, darkReflMask) * mullion;
  float ndv = clamp(abs(dot(nL, vL)), 0.0, 1.0);
  float fresnel = ${isPortalOut ? "0.42 + 0.56 * pow(1.0 - ndv, 2.2)" : "0.50 + 0.48 * pow(1.0 - ndv, 2.2)"};
  vec3 glassDiff = ${isPortalOut ? "vec3(0.001, 0.005, 0.008)" : "vec3(0.022, 0.095, 0.125)"} * day;
  vec3 glassRefl = envLin * vec3(0.58, 0.95, 1.12) * fresnel;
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
  float gF = ${isPortalOut ? "0.42 + 0.56 * pow(1.0 - gNdv, 2.2)" : "0.50 + 0.48 * pow(1.0 - gNdv, 2.2)"};
  float reflBright = clamp(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  float oppDark = ${isPortalOut ? "smoothstep(5.5, -1.5, vHbfLocalPos.x + (vHbfLocalPos.y - 8.0) * 0.35) * smoothstep(17.5, 11.0, vHbfLocalPos.y)" : "0.0"};
  gl_FragColor.a = uPassMode > 1.5 ? clamp(gF + 0.25, 0.45, 0.96) : ${isPortalOut ? "clamp(0.36 + reflBright * 0.48 + oppDark * 0.42, 0.38, 0.92)" : "clamp(0.58 + gF * 0.34, 0.56, 0.94)"};
  gl_FragColor.rgb = hbfFilmicSrgb(gl_FragColor.rgb, 1.08);`,
      );
  };
  mat.customProgramCacheKey = () => (isPortalOut ? "hbf-glass-portal-filmic-v7" : "hbf-glass-curtain-filmic-v7");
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
  mat.customProgramCacheKey = () => `hbf-filmic-${isEmissiveOnly ? "em" : "std"}-${Math.round(expScale * 100)}-v6`;
}
