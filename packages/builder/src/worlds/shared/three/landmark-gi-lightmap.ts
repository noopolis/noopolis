// Physically matched Cycles-to-Three.js GI lightmap, high-contrast dark polished granite reflections,
// dark clear sky/house-mirroring glass, live city-sun skylight patches, and hue-preserving filmic tone mapping.
import {
  DataTexture, EquirectangularReflectionMapping, LinearFilter, Matrix4, Mesh, MeshStandardMaterial, PMREMGenerator,
  UnsignedByteType, Vector3, type Material, type Object3D, type Texture, type WebGLRenderer, type WebGLRenderTarget,
} from "three";
import { CANOPY_MIRROR_GLSL, INDOOR_DAY_GLSL, STATION_FLOOR_GLSL } from "./landmark-floor-glsl.ts";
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
  /** Where the camera stands in the frame of the station (`eyeInFrame`). */
  readonly uHbfEye: { value: Vector3 };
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

const ENV_ROUGH_GLSL = `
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
`;

/** The baked pictures of a landmark by name, their carrier quads taken out of the scene so that no program is built for them. */
export function takeBakedPictures(scene: Object3D, materials: Set<Material>): Map<string, Texture> {
  const pictures = new Map<string, Texture>(), carriers: Object3D[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof Mesh) || !(obj.material instanceof MeshStandardMaterial) || !obj.material.map) return;
    const name = /__Hbf([A-Za-z]+)/.exec(obj.material.name)?.[1];
    if (!name) return;
    pictures.set(name, obj.material.map);
    materials.add(obj.material);
    carriers.push(obj);
  });
  for (const carrier of carriers) carrier.removeFromParent();
  return pictures;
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
  uHbfEye = { value: new Vector3() },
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
    uHbfEye,
  };
}

export function syncGiUniforms(gi: GiUniforms, lighting: SceneLighting, mode: "hall" | "upper" | "tief" = "hall", yaw = 0): void {
  if (mode === "tief") {
    gi.uSkyGain.value = 0.0; gi.uLampGain.value = 0.60; gi.uSunColor.value.set(0, 0, 0);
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
    gi.uLampGain.value = 0.14 + night * 1.0;
  }
  const s = lighting.sun;
  if (s && s.elevation > 0.05 && night < 0.85) {
    // Into the frame of the building, which stands turned by `yaw` on the map
    const [x, y, z] = s.direction, c = Math.cos(yaw), n = Math.sin(yaw);
    gi.uSunDir.value.set(x * c + z * n, y, z * c - x * n).normalize();
    const warm = (1 - night) * Math.min(1.15, s.exposure * 0.85);
    gi.uSunColor.value.set(s.color[0] * warm * 1.18, s.color[1] * warm * 0.98, s.color[2] * warm * 0.74);
  } else {
    gi.uSunColor.value.set(0, 0, 0);
  }
}

/** Lights a station part: from its baked pictures (`baked`, `floor` with a mirror) or, where it has none, by the hall's own light (`paint`). */
export function applyStationShader(mat: MeshStandardMaterial, gi: GiUniforms, kind: "baked" | "floor" | "paint" = "baked"): void {
  const isFloor = kind === "floor", isPaint = kind === "paint";
  if (!isPaint) { mat.lightMap = gi.uLmSky.value; mat.lightMapIntensity = 1.0; }
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uLmSky: gi.uLmSky, uLmLamp: gi.uLmLamp, uEnvHall: gi.uEnvHall, uEnvSite: gi.uEnvSite,
      uSkyGain: gi.uSkyGain, uLampGain: gi.uLampGain, uPassMode: gi.uPassMode,
      uSunDir: gi.uSunDir, uSunColor: gi.uSunColor, uHbfEye: gi.uHbfEye, uFloorMirror: { value: isFloor ? 1.0 : 0.0 },
    });

    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHbfLocalPos;\nvarying vec3 vHbfLocalNorm;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvHbfLocalPos = position;\nvHbfLocalNorm = normalize(objectNormal);",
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
uniform vec3 uSunDir, uSunColor, uHbfEye;
varying vec3 vHbfLocalPos, vHbfLocalNorm;
${FILMIC_GLSL}
${ENV_ROUGH_GLSL}${STATION_FLOOR_GLSL}${INDOOR_DAY_GLSL}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
  // Thin sheets and imported trains are seen from both sides
  vec3 seenNorm = normalize(vHbfLocalNorm) * (dot(vHbfLocalNorm, uHbfEye - vHbfLocalPos) < 0.0 ? -1.0 : 1.0);
  ${isPaint ? `vec3 sunPatch = vec3(0.0);
  vec3 giIrr = hbfPaintLight(vHbfLocalPos, seenNorm, uSunDir, uSunColor, uSkyGain, uLampGain);`
    : `vec3 skyIrr = texture2D(uLmSky, vLightMapUv).rgb;
  skyIrr = mix(vec3(dot(skyIrr, vec3(0.2126, 0.7152, 0.0722))), skyIrr, 0.55);  // The baked sky is bluer than the one drawn
  vec3 giIrr = (skyIrr * uSkyGain + texture2D(uLmLamp, vLightMapUv).rgb * uLampGain) * ${LM_RANGE.toFixed(1)};
  vec3 sunPatch = hbfCitySunPatch(vHbfLocalPos, seenNorm, uSunDir, uSunColor);`}
  vec3 diffOut = diffuseColor.rgb * (giIrr + sunPatch);
  vec3 specOut = vec3(0.0);
  if (uFloorMirror > 0.5 && vHbfLocalNorm.y > 0.5) {
    float joint = hbfSlabJointMask(vHbfLocalPos.xz);
    float roofed = hbfRoofedOver(vHbfLocalPos);
    diffOut = diffuseColor.rgb * ((giIrr + roofed * vec3(0.40, 0.37, 0.32)) * mix(vec3(0.85), vec3(0.25, 0.27, 0.30), clamp(uSkyGain / 0.54, 0.0, 1.0) * (1.0 - 0.9 * roofed)) + sunPatch * 0.80) * joint;
    specOut = hbfFloorGloss(vHbfLocalPos, uHbfEye, uSkyGain);
  } else if (uFloorMirror < 0.5) {  // The underside of a floor slab is a plain ceiling
    float ndv = clamp(abs(dot(normalize(vHbfLocalNorm), normalize(uHbfEye - vHbfLocalPos))), 0.0, 1.0);
    float specAmt = (1.0 - roughnessFactor) * (1.0 - roughnessFactor) * (0.04 + 0.34 * pow(1.0 - ndv, 4.0));
    specOut = hbfSampleEnvRough(uEnvHall, reflect(-normalize(uHbfEye - vHbfLocalPos), normalize(vHbfLocalNorm)), 0.032) * specAmt * mix(0.3, 1.0, uSkyGain);
  }
  ${isPaint ? "" : "if (vHbfLocalNorm.y < -0.9 && uSkyGain > 0.0) diffOut += hbfCeilingLight(vHbfLocalPos, uHbfEye, diffuseColor.rgb);"}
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
  }`,
      )
      .replace("#include <colorspace_fragment>", "gl_FragColor.rgb = hbfIndoorDay(hbfFilmicSrgb(gl_FragColor.rgb, 1.0), HBF_PAINT, smoothstep(0.3, 0.8, -vHbfLocalNorm.y), uHbfEye, uSkyGain);");
  };
  mat.customProgramCacheKey = () => `hbf-gi-filmic-${kind}-v22`;
}

// At night some offices behind the outer glass are lit, storey by storey.
const LIT_OFFICES = `
  vec2 office = floor(vec2((vHbfLocalPos.x + vHbfLocalPos.z) / 4.6, vHbfLocalPos.y / 6.85));
  float lit = step(0.62, fract(sin(dot(office, vec2(12.9898, 78.233))) * 43758.5453));
  glassDiff += vec3(0.30, 0.23, 0.14) * lit * (1.0 - day) * (0.55 + 0.45 * fract(vHbfLocalPos.y / 6.85));`;

export function applyGlassMirrorShader(
  mat: MeshStandardMaterial,
  envSiteTex: Texture,
  isPortalOut: boolean,
  uPassMode: { value: number },
  uSkyGain: { value: number },
  uHbfEye: { value: Vector3 },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uEnvSite"] = { value: envSiteTex };
    shader.uniforms["uPassMode"] = uPassMode;
    shader.uniforms["uSkyGain"] = uSkyGain;
    shader.uniforms["uHbfEye"] = uHbfEye;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vHbfLocalPos;\nvarying vec3 vHbfLocalNorm;")
      .replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvHbfLocalPos = position;\nvHbfLocalNorm = normalize(objectNormal);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uEnvSite;
uniform float uPassMode, uSkyGain;
uniform vec3 uHbfEye;
varying vec3 vHbfLocalPos, vHbfLocalNorm;
${FILMIC_GLSL}${CANOPY_MIRROR_GLSL}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
  vec3 vL = normalize(uHbfEye - vHbfLocalPos);
  vec3 nL = normalize(vHbfLocalNorm);
  if (!gl_FrontFacing) nL = -nL;
  vec2 paneCell = floor(vec2(vHbfLocalPos.x * 0.5, vHbfLocalPos.y / 2.2));
  vec2 paneJitter = sin(paneCell * vec2(12.7, 31.3) + vec2(0.4, 1.9)) * 0.028;
  vec3 nPane = normalize(nL + vec3(paneJitter.x, paneJitter.y, 0.0));
  vec3 rL = reflect(-vL, nPane);
  vec3 sampleDir = ${isPortalOut ? "rL" : "normalize(rL + vec3(0.0, 0.14, 0.0))"};
  float day = clamp(uSkyGain / 0.54, 0.0, 1.0);
  vec3 envRaw = texture2D(uEnvSite, hbfDirToEquirectUv(sampleDir)).rgb * ${LM_RANGE.toFixed(1)} * mix(0.02, 1.0, day);
  float mullion = 1.0 - max(smoothstep(0.92, 0.985, abs(fract(vHbfLocalPos.x * 0.5) - 0.5) * 2.0), smoothstep(0.92, 0.985, abs(fract(vHbfLocalPos.y / 2.2) - 0.5) * 2.0)) * 0.78;
  ${isPortalOut ? "envRaw = hbfUnderCanopy(envRaw, vHbfLocalPos, rL);" : ""}
  // The sky near the sun must not burn the pane white
  vec3 envLin = envRaw * mullion * 0.62 / (1.0 + 0.9 * dot(envRaw, vec3(0.2126, 0.7152, 0.0722)));
  float ndv = clamp(abs(dot(nL, vL)), 0.0, 1.0);
  float fresnel = ${isPortalOut ? "0.42 + 0.56 * pow(1.0 - ndv, 2.2)" : "0.50 + 0.48 * pow(1.0 - ndv, 2.2)"};
  vec3 glassDiff = ${isPortalOut ? "vec3(0.004, 0.020, 0.024)" : "vec3(0.008, 0.038, 0.050)"} * mix(0.1, 1.0, day);${isPortalOut ? "" : LIT_OFFICES}
  vec3 glassRefl = envLin * vec3(0.52, 1.02, 1.12) * fresnel;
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
        `float gNdv = clamp(abs(dot(normalize(vHbfLocalNorm), normalize(uHbfEye - vHbfLocalPos))), 0.0, 1.0);
  float gF = ${isPortalOut ? "0.42 + 0.56 * pow(1.0 - gNdv, 2.2)" : "0.50 + 0.48 * pow(1.0 - gNdv, 2.2)"};
  float reflBright = clamp(dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  gl_FragColor.a = uPassMode > 1.5 ? clamp(gF + 0.25, 0.45, 0.96) : ${isPortalOut ? "mix(0.42 + 0.3 * gF, 0.86, smoothstep(0.0, 0.35, uSkyGain))" : "clamp(0.58 + gF * 0.34, 0.56, 0.94)"};
  gl_FragColor.rgb = hbfFilmicSrgb(gl_FragColor.rgb, 1.08);`,
      );
  };
  mat.customProgramCacheKey = () => (isPortalOut ? "hbf-glass-portal-filmic-v11" : "hbf-glass-curtain-filmic-v10");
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

/** Signs, pictures and lamps share one atlas: the corner colour holds each part's glow in red and its baked shade in green. */
export function applyGlowShader(mat: MeshStandardMaterial, uPassMode: { value: number }): void {
  applyAgxExposureShader(mat, uPassMode, true);
  const filmic = mat.onBeforeCompile;
  mat.vertexColors = true;
  mat.onBeforeCompile = (shader, renderer) => {
    filmic(shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <color_fragment>", "diffuseColor.rgb *= vColor.g;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.r;");
  };
  mat.customProgramCacheKey = () => "hbf-glow-v1";
}
