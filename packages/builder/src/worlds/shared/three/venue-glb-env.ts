// Filmic ACES PBR shader patch, Detailed-look gamma handoff, and procedural PMREM environment maps
// for VenueGlbLayer (Miami outdoor sky, warm white plenary ballroom, and crisp neutral bilateral salon).
import {
  BackSide, Color, DataTexture, DoubleSide, EquirectangularReflectionMapping, Float32BufferAttribute, Mesh,
  MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PMREMGenerator, RepeatWrapping, RGBAFormat,
  Scene, Vector3, type Material, type Texture, type WebGLRenderer,
} from "three";
import { COURT_SKY, COURT_OUTPUT } from "./doral-court-light.ts";
import { doralNight } from "./doral-film-tone.ts";
import { ball } from "./doral-shapes.ts";
export interface VenueShaderUniforms {
  readonly exterior?: boolean;
  readonly detailed: { value: number };
  /** Daylight on what does not glow by itself: 1 by day, less in the evening. */
  readonly light: { value: Color };
}
/**
 * - Current look (detailed=0): applies ACES filmic tone curve + sRGB output directly to canvas.
 * - Detailed look (detailed=1): encodes linear HDR via pow(L, 1/2.2) into sceneRT so DetailedPostPass's
 *   toLinear() recovers exact physical radiance before its single ACES + bloom + FXAA pass.
 * - Baked GI (lmTex present): replaces flat directDiffuse with diffuseColor * lightmap * lmGain while
 *   keeping live directSpecular and PMREM indirectSpecular gloss active at 60 FPS.
 */
export function applyFilmicPbr(
  material: Material,
  envMap: Texture | null,
  uniforms: VenueShaderUniforms,
  envScale = 1.0,
  lmTex: Texture | null = null,
  lmGain = 1.0,
  lmFloor = 0.0,
): void {
  if (!(material instanceof MeshStandardMaterial || material instanceof MeshPhysicalMaterial)) return;
  const isDarkGlass = material.name.includes("Welcome_Door_Glass");
  const isRotSkyGlass = material.name.includes("Welcome_Rotunda_SkyGlass");
  const isGlass = !isDarkGlass && !isRotSkyGlass && (material.name.includes("Glass") || (material.transparent && material.opacity < 0.9));
  const isEmissive = material.emissiveIntensity > 0.05 && (material.emissive.r + material.emissive.g + material.emissive.b > 0.05);
  const isLowGlare = /carpet|cloth|curtain|flag|boxwood|hedge|leaf|flower|card_|mulch|runner|plate|seal|damask|wave/i.test(material.name);
  const useLm = !!lmTex && !isGlass && !isDarkGlass && !isRotSkyGlass && !isEmissive;
  if (isDarkGlass) {
    material.roughness = 0.04;
    material.metalness = 0.0;
  } else if (isGlass) {
    material.roughness = Math.min(material.roughness, 0.03);
    material.metalness = Math.max(material.metalness, 0.52);
  } else if (/paint_black/i.test(material.name) && !material.map) {
    material.color.setRGB(0.012, 0.013, 0.016);
    material.roughness = 0.08;
  } else if (/tire|tyre|rubber/i.test(material.name) && !material.map) {
    material.color.setRGB(0.022, 0.022, 0.025);
    material.roughness = 0.78;
    material.metalness = 0.0;
  } else if (/cream_leather/i.test(material.name)) {
    material.color.setRGB(0.99, 1.22, 1.12); // the empty chairs take the cream of the chairs people sit on
  }
  if (useLm && lmTex) {
    material.lightMap = lmTex;
    material.lightMapIntensity = 1.0;
    material.vertexColors = false;
  }
  if (envMap) {
    material.envMap = envMap;
    material.envMapIntensity = (isDarkGlass ? 0.04 : isGlass ? 2.1 : isLowGlare ? 0.08 : 0.65) * envScale;
  }
  if (material.userData["doralFilmic"]) return;
  material.userData["doralFilmic"] = true;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.uniforms["uVenueDetailed"] = uniforms.detailed;
    shader.uniforms["uVenueLight"] = uniforms.light;
    if (uniforms.exterior) {
      shader.uniforms["uDoralNight"] = doralNight;
      shader.uniforms["uRoomFinish"] = { value: /^Lodge_(Glass|Curtain|Room)/.test(material.name) ? 2 : /^Lodge_/.test(material.name) ? 1 : 0 };
      shader.vertexShader = "varying vec3 vCourtM;\n" + shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
        vec4 courtVertex = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          courtVertex = instanceMatrix * courtVertex;
        #endif
        vCourtM = ((modelMatrix * courtVertex).xyz - vec3(-182., .335, 16.)) * 2.4;`);
      shader.fragmentShader = COURT_SKY + shader.fragmentShader;
    }
    if (useLm && lmTex) {
      shader.uniforms["uVenueLm"] = { value: lmTex };
      shader.uniforms["uVenueLmGain"] = { value: lmGain };
      shader.uniforms["uVenueLmFloor"] = { value: lmFloor };
      shader.fragmentShader = `uniform float uVenueDetailed;\nuniform vec3 uVenueLight;\nuniform sampler2D uVenueLm;\nuniform float uVenueLmGain;\nuniform float uVenueLmFloor;\n${shader.fragmentShader}`;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#ifdef USE_LIGHTMAP
  vec3 vGi = texture2D(uVenueLm, vLightMapUv).rgb * uVenueLmGain + vec3(uVenueLmFloor);
  reflectedLight.directDiffuse = vec3(0.0);
  reflectedLight.indirectDiffuse = diffuseColor.rgb * vGi;
#endif`,
      );
    } else {
      shader.fragmentShader = `uniform float uVenueDetailed;\nuniform vec3 uVenueLight;\n${shader.fragmentShader}`;
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <tonemapping_fragment>",
      `// Glass and water mirror the sky: with the sun down it is rose, not blue.
      float vPale = min(1.0, 3.0 - uVenueLight.r - uVenueLight.g - uVenueLight.b) * clamp(1.0 - gl_FragColor.r / max(gl_FragColor.b, 0.001), 0.0, 1.0);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.20, 0.95, 0.90), vPale);
      vec3 ownGlow = mix(totalEmissiveRadiance, dot(totalEmissiveRadiance, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.20, 0.95, 0.90), step(totalEmissiveRadiance.r * 2.0, totalEmissiveRadiance.b));
      gl_FragColor.rgb = mix(ownGlow, gl_FragColor.rgb, uVenueLight);
      if (uVenueDetailed < 0.5) {
        vec3 x = max(vec3(0.0), gl_FragColor.rgb * 1.05);
        gl_FragColor.rgb = clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
      }`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <colorspace_fragment>",
      `if (uVenueDetailed >= 0.5) {
        gl_FragColor.rgb = pow(max(gl_FragColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  ${uniforms.exterior ? COURT_OUTPUT : ""}
      } else {
        #include <colorspace_fragment>
      }`,
    );
  };
  material.customProgramCacheKey = () => `doral-filmic-${useLm ? "gi" : "pbr"}-${uniforms.exterior ? "court" : "room"}-v8`;
  material.needsUpdate = true;
}
/** Synthesizes a bright December Miami HDR sky dome and prefilters it through PMREMGenerator for crisp reflections. */
export function buildMiamiPmrem(renderer: WebGLRenderer): Texture | null {
  try {
    const pmrem = new PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new Scene();
    const geo = ball(40, 24, 16);
    const pos = geo.attributes["position"]!;
    const colors = new Float32Array(pos.count * 3);
    const v = new Vector3();
    const sunDir = new Vector3(0.4628, 0.5439, 0.6999).normalize();
    const cZenith = new Color(0.14, 0.42, 0.92), cHorizon = new Color(0.84, 0.92, 1.0), cGround = new Color(0.68, 0.58, 0.46);
    const tmp = new Color();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      if (v.y >= 0) {
        tmp.copy(cHorizon).lerp(cZenith, Math.pow(v.y, 0.52));
        const sunDot = Math.max(0, v.dot(sunDir));
        const sunGlow = Math.pow(sunDot, 24) * 5.5 + Math.pow(sunDot, 4) * 0.45;
        tmp.r += sunGlow * 1.1;
        tmp.g += sunGlow * 0.98;
        tmp.b += sunGlow * 0.82;
      } else {
        tmp.copy(cHorizon).lerp(cGround, Math.min(1, Math.pow(-v.y, 0.35)));
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    const mat = new MeshBasicMaterial({ vertexColors: true, side: BackSide });
    geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
    envScene.add(new Mesh(geo, mat));
    const rt = pmrem.fromScene(envScene, 0.02);
    geo.dispose();
    mat.dispose();
    pmrem.dispose();
    return rt.texture;
  } catch {
    return null;
  }
}
/** Synthesizes an interior ballroom PMREM envMap: lower soft warm white for Plenary, or crisp neutral white for Bilateral. */
export function buildInteriorPmrem(renderer: WebGLRenderer, mode: "plenary" | "bilateral"): Texture | null {
  try {
    const pmrem = new PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new Scene();
    const geo = ball(24, 20, 12);
    const pos = geo.attributes["position"]!;
    const colors = new Float32Array(pos.count * 3);
    const v = new Vector3();
    const cCeil = mode === "plenary" ? new Color(0.60, 0.565, 0.53) : new Color(1.15, 1.15, 1.14);
    const cWall = mode === "plenary" ? new Color(0.48, 0.44, 0.41) : new Color(0.95, 0.95, 0.94);
    const cFloor = mode === "plenary" ? new Color(0.14, 0.14, 0.18) : new Color(0.24, 0.28, 0.38);
    const tmp = new Color();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      if (v.y >= 0) tmp.copy(cWall).lerp(cCeil, Math.pow(v.y, 0.55));
      else tmp.copy(cWall).lerp(cFloor, Math.min(1, Math.pow(-v.y, 0.5)));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    const mat = new MeshBasicMaterial({ vertexColors: true, side: BackSide });
    geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
    envScene.add(new Mesh(geo, mat));
    const rt = pmrem.fromScene(envScene, 0.04);
    geo.dispose();
    mat.dispose();
    pmrem.dispose();
    return rt.texture;
  } catch {
    return null;
  }
}
/** Synthesizes a tileable fine woven carpet texture + soft fabric waves bump map for Welcome & Terrace carpets. */
export function buildWovenCarpetBump(): DataTexture {
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // Fine cross-woven loop pile + soft gentle broad wave undulation across tile
      const weave = ((x & 1) ^ (y & 1)) ? 18 : -18;
      const twill = Math.sin(((x + y * 0.5) / S) * Math.PI * 32) * 14;
      const wave = Math.sin((x / S) * Math.PI * 2 + Math.sin((y / S) * Math.PI * 2) * 0.8) * 38;
      const grain = (((x * 73856093) ^ (y * 19349663)) & 31) - 16;
      const v = Math.max(0, Math.min(255, Math.round(128 + weave + twill + wave + grain)));
      const idx = (y * S + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  const tex = new DataTexture(data, S, S, RGBAFormat);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.needsUpdate = true;
  return tex;
}
/** Creates a bright sunlit Miami sky dome mesh for exterior summit zones so Detailed ACES hits photo sky luminance (~255). */
export function buildSunlitSkyDome(radius = 85, clearBlue = false): Mesh {
  const geo = ball(radius, 24, 16);
  const pos = geo.attributes["position"]!;
  const colors = new Float32Array(pos.count * 3);
  const v = new Vector3();
  const cZen = clearBlue ? new Color(0.088, 0.215, 0.45) : new Color(2.35, 2.45, 2.58);
  const cHor = clearBlue ? new Color(0.82, 1.12, 1.54) : new Color(2.85, 2.85, 2.84);
  const cLow = clearBlue ? new Color(0.72, 0.96, 1.36) : new Color(1.65, 1.62, 1.58);
  const tmp = new Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    if (v.y >= 0) {
      tmp.copy(cHor).lerp(cZen, Math.pow(v.y, clearBlue ? 0.48 : 0.65));
      if (clearBlue) {
        const wisp = Math.max(0, Math.sin(v.x * 5.2 + v.y * 9.0) * Math.cos(v.z * 4.1 - v.x * 3.0)) * 0.09 * (1 - v.y);
        tmp.r += wisp;
        tmp.g += wisp;
        tmp.b += wisp;
      }
    } else tmp.copy(cHor).lerp(cLow, Math.min(1, -v.y * 2));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  const mat = new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false });
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}
/** Calibrates welcome-ground-garden: woven scarlet carpet, dark garden soil border (replacing white strip), and dark boxwood. */
export function calibrateGardenMaterial(m: MeshStandardMaterial, carpetBump: Texture | null): void {
  const n = m.name.toLowerCase();
  if (n.includes("carpet")) {
    m.color.setRGB(1.18, 0.26, 0.24);
    m.emissive.setRGB(0.06, 0.008, 0.008);
    m.emissiveIntensity = 0.65;
    m.roughness = Math.max(m.roughness, 0.94);
    if (carpetBump) {
      m.bumpMap = carpetBump;
      m.bumpScale = 0.036;
    }
  } else if (n.includes("kerb") || n.includes("mulch") || n.includes("travertine")) {
    m.map = null;
    m.color.setRGB(0.055, 0.042, 0.028);
    m.roughness = 0.96;
  } else if (n.includes("boxwood")) {
    // Keep sunlit green tops & rich leafy green sides matching real Welcome Spot photos (NOT pitch black!)
    m.color.setRGB(1.12, 1.24, 0.96);
    m.roughness = 0.84;
  } else if (n.includes("flower_leaf_dark") || n.includes("bark")) {
    m.color.setRGB(0.05, 0.07, 0.03);
    m.roughness = 0.94;
  } else if (n.includes("flower_leaf")) {
    m.color.setRGB(0.28, 0.38, 0.16);
    m.roughness = 0.88;
  } else if (n.includes("poinsettia") || n.includes("pansy")) {
    m.color.multiplyScalar(0.82);
    m.roughness = 0.72;
  }
}
/** Converts an embedded Cycles equirectangular courtyard reflection probe into a sharp PMREM glass envMap. */
export function buildGlassReflectionEnv(renderer: WebGLRenderer, equirectTex: Texture): Texture | null {
  try {
    equirectTex.mapping = EquirectangularReflectionMapping;
    equirectTex.needsUpdate = true;
    const pmrem = new PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(equirectTex);
    pmrem.dispose();
    return rt.texture;
  } catch {
    return null;
  }
}
/** Replaces clearcoat/UV-less wet-stone materials on Welcome fountain with clean light-grey limestone matching Cycles. */
export function calibrateFountainMaterial(m: MeshStandardMaterial, hasUv0: boolean): MeshStandardMaterial {
  const n = m.name.toLowerCase();
  if (n.includes("clearwater")) {
    return new MeshStandardMaterial({
      name: "WelcomeFountain_SprayClean", color: new Color(0.94, 0.96, 0.98),
      roughness: 0.14, metalness: 0.0, opacity: 0.58, transparent: true, side: DoubleSide,
    });
  }
  if (n.includes("water")) {
    return new MeshStandardMaterial({
      name: "WelcomeFountain_PoolClean", color: new Color(0.42, 0.45, 0.44),
      roughness: 0.18, metalness: 0.0, opacity: 0.60, transparent: true, side: DoubleSide,
    });
  }
  if (!hasUv0) {
    // Replace MeshPhysicalMaterial (clearcoat=0.95 + texCoord=-1) completely so bowls render as smooth light-grey stone!
    return new MeshStandardMaterial({
      name: "WelcomeFountain_LimestoneClean", color: new Color(0.76, 0.75, 0.71),
      roughness: 0.76, metalness: 0.0, side: DoubleSide,
    });
  }
  if (m instanceof MeshPhysicalMaterial) m.clearcoat = 0.0;
  m.color.setRGB(1.42, 1.39, 1.32);
  m.roughness = Math.max(m.roughness, 0.72);
  m.metalness = 0.0;
  m.side = DoubleSide;
  return m;
}
/** Ensures G20 sign reads as lit warm orange-gold letters with crisp red & white double-stripe swoosh. */
export function calibrateLettersMaterial(m: MeshStandardMaterial, nodeName: string): MeshStandardMaterial {
  if (/wave_white/i.test(nodeName)) {
    const c = m.clone();
    c.name = "G20_WaveWhite_Crisp";
    c.color.setRGB(0.95, 0.94, 0.92);
    c.emissive.setRGB(0.08, 0.08, 0.08);
    c.metalness = 0.0;
    c.roughness = 0.42;
    return c;
  }
  const n = m.name.toLowerCase();
  if (n.includes("gold") || n.includes("ring")) {
    m.color.setRGB(1.0, 0.56, 0.14);
    m.emissive.setRGB(0.24, 0.09, 0.01);
    m.emissiveIntensity = 1.0;
    m.metalness = 0.30;
    m.roughness = 0.30;
  } else if (n.includes("wave") || n.includes("red")) {
    m.color.setRGB(0.88, 0.018, 0.015);
    m.emissive.setRGB(0.10, 0.002, 0.002);
    m.metalness = 0.0;
    m.roughness = 0.40;
  }
  return m;
}
/** Synthesizes a 4x2 varied architectural window glass texture: dark interior depth, soft side curtains, warm room glow & sky/palm reflections. */
export function buildClubhouseGlassTex(): DataTexture {
  const W = 256, H = 128;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const col = Math.floor(x / 64), row = Math.floor(y / 64);
      const u = (x % 64) / 64, v = (y % 64) / 64;
      const seed = (col * 17 + row * 31) % 7;
      // Draped cream side curtains (width varies slightly per window!)
      const cEdge = 0.16 + (seed % 3) * 0.05;
      const inCurtain = u < cEdge || u > 1 - cEdge;
      const fold = 0.85 + 0.15 * Math.sin(u * 48 + seed);
      // Warm lit interior room behind ~40% of windows vs deep shaded ballroom depth behind others
      const lit = seed === 1 || seed === 3 || seed === 5 ? 1 : 0;
      let r = lit ? 52 : 16, g = lit ? 40 : 19, b = lit ? 26 : 24;
      if (inCurtain) {
        r = (lit ? 132 : 84) * fold;
        g = (lit ? 118 : 78) * fold;
        b = (lit ? 96 : 68) * fold;
      }
      // Subtle reflected Miami sky gradient + dark palm frond silhouette across upper glass!
      const skyF = Math.pow(v, 1.35) * 0.42;
      const palm = Math.sin(u * 14 + v * 6 + seed * 1.4) * Math.cos(v * 9 - u * 5) > 0.38 && v > 0.35 ? 0.55 : 1.0;
      r = Math.min(255, Math.round(r * (1 - skyF) + 120 * skyF * palm));
      g = Math.min(255, Math.round(g * (1 - skyF) + 158 * skyF * palm));
      b = Math.min(255, Math.round(b * (1 - skyF) + 195 * skyF * palm));
      const idx = (y * W + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  const tex = new DataTexture(data, W, H, RGBAFormat);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(0.55, 0.55);
  tex.needsUpdate = true;
  return tex;
}
