// Material refinement for the Doral 3D entrance GLBs: exact AgX filmic tone mapping + linear-to-sRGB
// parity when rendering inside Builder's offscreen CinematicPostPass target, calibrated IBL vs sun
// contrast (no washed-out ambient), strong Cycles-baked AO on static stone, warm sunlit limestone,
// backlit palm/foliage translucency, anisotropic pavers/lawn, and evening emissive glow tracking.
import {
  Color, DoubleSide, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Vector3,
  type Material, type Object3D,
} from "three";
import {
  DORAL_AGX_SRGB_GLSL, DORAL_GI_UNIFORM_DECLS, GREY_REFLECTION, injectDoralGiLighting,
  type DoralGiPair, type DoralGiUniforms,
} from "./doral-gi-lightmap.ts";
import { doralNight } from "./doral-film-tone.ts";
import { ARRIVAL_CEILING, ARRIVAL_FLOOR, ARRIVAL_LAWN, ARRIVAL_LEAVES, ARRIVAL_PLANT, ARRIVAL_ROAD, COURT_STONE, FOUNTAIN_STONE } from "./doral-arrival-shaders.ts";
import { applyDoralPhotoTone } from "./doral-photo-tones.ts";
import { nightFinish } from "./doral-night.ts";
import { ROOM_GLASS } from "./doral-room-glass.ts";
export interface DoralMaterialContext {
  readonly sunDir: { value: Vector3 };
  readonly sunStrength: { value: number };
  readonly windClock: { value: number };
  readonly wet: { value: number };
  // 1.0 when rendering into an offscreen post-process RenderTarget (Three.js skips tonemapping + sRGB encode).
  readonly encodeOffscreen: { value: number };
  readonly exposure: { value: number };
  readonly gi: DoralGiUniforms;
  readonly anisotropy: number;
  readonly emissives: { mat: MeshStandardMaterial; base: number }[];
}
const FOLIAGE_PART = /palm|hedge|flowerbed|tropical|broadleaf|wall-plants|welcome-ground/;
const ARCH_PART = /venue-|fountain|urn|g20-letters/;
const GROUND_PART = /paving|lawn|golf|welcome-ground|arrival-details/;
const LAWN_PART = /lawn|golf/;
const LEAFY = /floralcurb|goldhedge|shrub/i;
export const VEHICLE_PART = /limousine|escort|police|sedan|suv|golf-cart|press-van/;
// Calibrated warm weathered cream limestone, rich terracotta tile, dark grass, and grey stamped concrete.
const WARM_CREAM_STUCCO = new Color(0.94, 0.84, 0.70), WARM_TERRACOTTA = new Color(0.88, 0.44, 0.28);
const DARK_CANOPY_SOFFIT = new Color(0.42, 0.30, 0.20), DARK_PORCH_FLOOR = new Color(0.32, 0.24, 0.18);
const OLIVE_BERMUDA_LAWN = new Color(0.145, 0.175, 0.022);
const DRIVE_GREY_CONCRETE = new Color(0.84, 0.85, 0.87), KERB_LIGHT_GREY = new Color(0.88, 0.90, 0.92);
export function refineDoralPartMaterials(
  root: Object3D,
  partId: string,
  castShadow: boolean,
  receiveShadow: boolean,
  ctx: DoralMaterialContext,
  giPair: DoralGiPair | null = null,
): void {
  const isFoliagePart = FOLIAGE_PART.test(partId);
  const isArchPart = ARCH_PART.test(partId);
  const isGroundPart = GROUND_PART.test(partId);
  const isLawnPart = LAWN_PART.test(partId);
  const isVehiclePart = VEHICLE_PART.test(partId);
  const seen = new Set<Material>();
  root.traverse((obj) => {
    if (!(obj instanceof Mesh) || !obj.visible) return;
    obj.castShadow = castShadow;
    obj.receiveShadow = receiveShadow;
    obj.frustumCulled = true;
    const hasUv1 = Boolean(obj.geometry.getAttribute("uv1")), hasColor = Boolean(obj.geometry.getAttribute("color"));
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof MeshStandardMaterial) || seen.has(mat)) continue;
      seen.add(mat);
      const name = (mat.name || "").toLowerCase();
      const isArchGlass = (isArchPart || partId === "doral-arrival-details") && /glass|window/.test(name) && !/frame/.test(name);
      const isPorchLamp = (partId === "venue-porte-cochere" && /downlight|interior_warm/.test(name))
        || (partId === "doral-arrival-details" && /warmglow|lobbywarm/.test(name));
      const isInteriorWarm = isArchPart && !isPorchLamp && /interior|curtain|warm_glow/.test(name);
      const isWelcomeFront = partId === "venue-welcome-front";
      const isWelcomeSteps = isWelcomeFront && /carpet/.test(name);
      const isCarpet = !isWelcomeSteps && /carpet/.test(name);
      const isBoxwood = /boxwood/.test(name);
      const isFlowerBloom = /poinsettia|pansy|marigold|petunia|crimson|berry/.test(name);
      const isG20Navy = partId === "g20-letters" && /navy|plinth/.test(name), isG20Red = partId === "g20-letters" && /wavered|red/.test(name);
      const isBrushedGold = /gold|brass/.test(name);
      const isGlassOrWater = /glass|window|water|stream|chrome|mirror|visor|windshield/.test(name)
        || (mat instanceof MeshPhysicalMaterial && (mat.transmission > 0.1 || mat.clearcoat > 0.3));
      const isEmissive = mat.emissive && (mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.08);
      const isFoliageMat = isFoliagePart && !isFlowerBloom && !isBoxwood && !/trunk|bark|chip|pot|urn|stone|soil|mulch|kerb|terra|stucco|wood|carpet|mark|travertine/.test(name);
      const isLawnMat = isLawnPart && !/mulch|soil|leaf/.test(name);

      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.aoMap]) {
        if (tex) tex.anisotropy = Math.max(tex.anisotropy, ctx.anisotropy);
      }

      if (isWelcomeSteps || isCarpet) Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: -0.2, polygonOffsetUnits: -6 }); // it lies flat on the stone
      if (isVehiclePart && !mat.map) {
        if (/paint_black|moto_black/.test(name)) { mat.color.setHex(0x090b0f); mat.roughness = 0.14; mat.metalness = 0.22; }
        else if (/tire|tyre/.test(name)) { mat.color.setHex(0x14161a); mat.roughness = 0.82; mat.metalness = 0.0; }
      }
      if (isArchGlass) {
        mat.transparent = true; mat.opacity = 0.86; mat.depthWrite = true;
        mat.color.setHex(0x0b1c2e); mat.roughness = 0.04; mat.metalness = 0.14; mat.envMapIntensity = 0.35;
      } else if (isWelcomeSteps) {
        mat.color.setRGB(0.22, 0.0001, 0.0001); mat.roughness = 0.96; mat.metalness = 0.0; mat.envMapIntensity = 0.001;
      } else if (isCarpet) {
        if (mat.map) mat.color.setRGB(0.86, 1.92, 2.10); else mat.color.setRGB(0.48, 0.036, 0.040);
        mat.roughness = 0.94; mat.metalness = 0.0; mat.envMapIntensity = 0.002;
      } else if (isBoxwood) {
        mat.color.multiply(new Color(1.08, 1.14, 0.78)); mat.roughness = 0.92; mat.metalness = 0.0; mat.envMapIntensity = 0.002;
      } else if (isFlowerBloom) {
        mat.color.multiply(new Color(1.06, 1.08, 1.04)); mat.roughness = 0.68; mat.envMapIntensity = 0.003;
      } else if (isG20Navy) {
        mat.color.setRGB(0.006, 0.010, 0.028); mat.roughness = 0.92; mat.metalness = 0.0; mat.envMapIntensity = 0.001;
      } else if (isG20Red) {
        mat.color.setRGB(0.42, 0.003, 0.003); mat.roughness = 0.62; mat.envMapIntensity = 0.004;
      } else if (isBrushedGold) {
        mat.color.setRGB(1.18, 0.56, 0.075); mat.roughness = 0.44; mat.metalness = 0.16; mat.envMapIntensity = 0.14;
      } else if (isPorchLamp) {
        mat.emissive.setHex(/downlight/.test(name) ? 0xff9a24 : 0xffaa38);
        mat.emissiveIntensity = /downlight/.test(name) ? 4.5 : 1.9; mat.envMapIntensity = 0.02;
        ctx.emissives.push({ mat, base: /downlight/.test(name) ? 5.2 : 2.4 });
      } else if (isInteriorWarm) {
        mat.color.multiply(new Color(0.55, 0.44, 0.30)); mat.emissive.setHex(0xffc978);
        mat.emissiveIntensity = 0.08; mat.envMapIntensity = 0.01; ctx.emissives.push({ mat, base: 0.35 });
      } else if (isGlassOrWater || isVehiclePart) {
        mat.envMapIntensity = isVehiclePart ? (/glass|window|chrome/.test(name) ? 0.26 : 0.08) : 0.65;
        if (/basinwater/.test(name) && mat instanceof MeshPhysicalMaterial) { mat.clearcoat = 0.05; mat.envMapIntensity = 0.12; mat.color.setRGB(0.020, 0.020, 0.016); } // a dark pool, not a blue mirror
      } else if (isLawnMat) {
        mat.color.multiply(OLIVE_BERMUDA_LAWN);
        mat.roughness = Math.max(mat.roughness, 0.88);
        mat.envMapIntensity = 0.004;
      } else if (isFoliageMat) {
        if (hasColor && /palm/.test(partId)) {
          mat.color.setRGB(1.0, 1.0, 0.96);
        } else if (/royal-palm/.test(partId)) mat.color.multiply(new Color(0.40, 0.42, 0.24));
        else if (/hedge/.test(partId)) mat.color.multiply(new Color(0.32, 0.36, 0.22));
        else if (/broadleaf/.test(partId)) mat.color.multiply(new Color(0.20, 0.24, 0.13));
        mat.envMapIntensity = 0.004;
      } else if (isFoliagePart && /trunk|bark|wood|stem|stitch/.test(name)) {
        // Pale grey ringed palm trunks (preserve real library bark + moss patches!)
        mat.color.setRGB(hasColor ? 1.08 : 0.96, hasColor ? 1.07 : 0.94, hasColor ? 1.03 : 0.90);
        mat.roughness = Math.max(mat.roughness, 0.92);
        mat.envMapIntensity = 0.002;
      } else if (isGroundPart) {
        mat.envMapIntensity = 0.004;
        if (partId === "doral-arrival-details") {
          if (/stampedconcrete/.test(name)) mat.envMapIntensity = 0.05;
          else if (/bermudala/.test(name)) mat.color.setRGB(1, 1, 1);
          else if (/coralstone/.test(name)) for (const tex of [mat.map, mat.normalMap]) tex?.repeat.set(2.4, 2.4);
          else if (/mulch/.test(name)) mat.color.multiply(new Color(0.56, 0.78, 0.95));
          else if (/roadhedge|hedgemicro/.test(name)) mat.color.multiply(new Color(1.38, 1.05, 1.95));
          else if (/darksoffit/.test(name)) mat.color.multiply(new Color(0.38, 0.36, 0.34));
        }
        if (partId === "entrance-paving") {
          if (/kerb|curb/.test(name)) mat.color.multiply(KERB_LIGHT_GREY);
          else if (!/drain|iron/.test(name)) mat.color.multiply(DRIVE_GREY_CONCRETE);
        }
      } else if (isWelcomeFront) {
        // Welcome Spot house front: sunlit central pillar warm cream (p50=227); recessed facade & soffit in soft pinkish shade.
        mat.envMapIntensity = 0.003;
        if (/soffit/.test(name)) {
          mat.color.setRGB(0.16, 0.085, 0.072);
          mat.roughness = 0.94;
        } else if (/sunlit_pillar/.test(name)) mat.color.setRGB(1.74, 1.70, 1.50);
        else if (/door_white/.test(name)) mat.color.setRGB(0.56, 0.44, 0.40);
        else if (/stucco|trim|travertine/.test(name)) mat.color.setRGB(0.52, 0.34, 0.31);
      } else if (partId === "horse-fountain") {
        mat.color.multiply(new Color(1.42, 1.48, 1.44));
        mat.envMapIntensity = 0.006;
      } else if (partId === "lion-fountain") {
        // Preserve packed weathered ochre/moss stone, normal map & wet dark glossy splash zones under bowls!
        if (/wet/.test(name)) { mat.roughness = 0.34; mat.metalness = 0.02; mat.envMapIntensity = 0.14; }
        else { mat.roughness = Math.max(mat.roughness, 0.84); mat.metalness = 0.0; mat.envMapIntensity = 0.004; }
      } else if (isArchPart) {
        mat.envMapIntensity = 0.005;
        if (mat.aoMap) mat.aoMapIntensity = 2.2;
        if (partId === "venue-porte-cochere") {
          if (/soffit/.test(name)) mat.roughness = 0.92;
        } else if (/soffit|coffer/.test(name)) {
          mat.color.multiply(DARK_CANOPY_SOFFIT);
        } else if (/porch_stone/.test(name)) {
          mat.color.multiply(DARK_PORCH_FLOOR);
        } else if (/terracotta/.test(name)) {
          mat.color.multiply(WARM_TERRACOTTA);
        } else if (/stucco|stone|limestone|column|wall|trim|balustr|plaster|facade|arch|cornice|travertine|frame/.test(name) || !name) {
          mat.color.multiply(WARM_CREAM_STUCCO);
        }
      } else {
        mat.envMapIntensity = 0.006;
      }

      if (isEmissive && !isInteriorWarm && !isPorchLamp) {
        ctx.emissives.push({ mat, base: mat.emissiveIntensity || 1.0 });
      }

      if (isFoliageMat && mat.map && (mat.transparent || mat.alphaTest > 0 || /frond|leaf|leaves|curtain|fern|flower|bromeliad|canopy/.test(name))) {
        mat.transparent = false;
        mat.alphaTest = 0.36;
        mat.side = DoubleSide;
      }
      if (castShadow && !isArchGlass) mat.shadowSide = DoubleSide;

      applyDoralPhotoTone(mat, partId);
      if (/house_stucco|proshop_cream|welcome_cream_stucco/.test(name)) {
        mat.normalScale.setScalar(.04); mat.aoMapIntensity = .42; mat.roughness = .92;
      }

      // Leaves, flowers and people of the arrival part carry their baked light in their own colours, not in the lightmap.
      const ownLight = hasColor && partId === "doral-arrival-details" && !/lawnblades/.test(name);
      const useLightmap = Boolean(giPair && hasUv1 && !ownLight && !isArchGlass && !isPorchLamp && !isEmissive);
      const useVertexGi = Boolean(!useLightmap && hasColor && !isArchGlass && !isPorchLamp && !isEmissive
        && (/palm/.test(partId) || partId === "doral-arrival-details"));
      if (useLightmap && giPair) { mat.lightMap = giPair.lmSky; mat.lightMapIntensity = 1.0; }
      if (useVertexGi) mat.vertexColors = true;

      const isGreyRoad = partId === "entrance-paving" && /courtpavers|travertineapron/.test(name);
      const isArrivalRoad = partId === "doral-arrival-details" && /stampedconcrete/.test(name);
      if (isArrivalRoad || isGreyRoad || /house_floor/.test(name)) {
        mat.normalScale.setScalar(isArrivalRoad ? .11 : .055);
        mat.roughness = 0.88;
        mat.envMapIntensity = 0.018;
      }
      const isArrivalPlant = partId === "doral-arrival-details" && /bermudala|mulch|roadhedge|hedgemicro|floralcurb|goldhedge/.test(name)
        || partId === "doral-arrival-houses" && /shrub|soffit|house_floor/.test(name);
      const isFountainStone = partId === "lion-fountain" && !/water|stream|uplight/.test(name);
      const mode = isFountainStone ? "fountain_stone" : isVehiclePart ? "vehicle" : isArchGlass ? "glass" : isLawnMat ? "lawn" : isFoliageMat ? "foliage"
        : partId === "doral-arrival-houses" && /house_pane/.test(name) ? "room_glass" : isArrivalRoad ? "arrival_road" : isArrivalPlant ? "arrival_plant"
        : isGreyRoad ? "paving" : (isArchPart || isGroundPart || isCarpet) && !isPorchLamp ? "arch" : "base";
      const matteNoSpec = isWelcomeSteps || isCarpet || isG20Navy || isBoxwood || isFlowerBloom
        || (partId === "doral-arrival-details" && /bermudala|mulch|hedge|tworow/.test(name))
        || /palm/.test(partId)
        || (partId === "lion-fountain" && !/wet|stream|uplight/.test(name))
        || (isWelcomeFront && /soffit|stucco|trim|door_white/.test(name))
        || (partId === "doral-arrival-houses" && /house_(dark|pane)/.test(name)); // deep rooms: no sun shine on the black
      // The house walls stand in the evening sky light: the lamps on them glow a little less yellow than on the porch.
      injectDoralOutputShader(mat, ctx, mode, matteNoSpec, useLightmap ? giPair : null, useVertexGi, !partId.startsWith("doral-arrival-") || /house_(wood|soffit)/.test(name) ? 1 : isArrivalRoad ? 0.85 : partId === "doral-arrival-houses" ? 0.1 : 0.35, nightFinish(partId, name, mode));
      mat.needsUpdate = true;
    }
  });
}

/** Lamps close by must not burn the red carpet out: its red rolls off and keeps a little grey. */
const CARPET_AT_NIGHT = "float lit = max(gl_FragColor.r, 0.0001), held = 0.16 * (1.0 - exp(-lit / 0.16));\ngl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * held / lit + vec3(0.0, 0.05, 0.06) * held, uDoralNight);\n";

type ShaderMode = "base" | "fountain_stone" | "arch" | "paving" | "arrival_road" | "arrival_plant" | "foliage" | "lawn" | "glass" | "room_glass" | "vehicle";

export function injectDoralOutputShader(
  mat: MeshStandardMaterial,
  ctx: DoralMaterialContext,
  mode: ShaderMode,
  matteNoSpec = false,
  giPair: DoralGiPair | null = null,
  useVertexGi = false,
  lampColour = 1, finish = "",
): void {
  const useLm = Boolean(giPair);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms["uDoralSunDir"] = ctx.sunDir;
    shader.uniforms["uDoralSunStrength"] = ctx.sunStrength;
    shader.uniforms["uDoralWet"] = ctx.wet;
    shader.uniforms["uDoralClock"] = ctx.windClock;
    shader.uniforms["uDoralEncodeOffscreen"] = ctx.encodeOffscreen;
    shader.uniforms["uDoralExposure"] = ctx.exposure;
    shader.uniforms["uDoralSkyGain"] = ctx.gi.skyGain;
    shader.uniforms["uDoralLampGain"] = ctx.gi.lampGain;
    Object.assign(shader.uniforms, { uDoralPlantGain: ctx.gi.plantGain, uDoralNight: doralNight });
    if (giPair) {
      shader.uniforms["uDoralLmSky"] = { value: giPair.lmSky };
      shader.uniforms["uDoralLmLamp"] = { value: giPair.lmLamp };
    }

    const inPlace = !!finish || !/base|foliage|vehicle/.test(mode); // needs its place in the world
    if (inPlace) {
      shader.vertexShader = "varying vec3 vDoralWorld;\n" + shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        // The lawn blades are instances: each one takes the light and dark of its own spot.
        `#include <worldpos_vertex>
        #ifdef USE_INSTANCING
          vDoralWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vDoralWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`,
      );
    }

    const modeBlock = mode === "foliage" && !finish
      ? [
        // Subtle warm-olive translucency (tamed so backlit horizon trees & palm crowns never glow bright lime!).
        "vec3 dSun = normalize(uDoralSunDir);",
        "vec3 dV = normalize(vViewPosition);",
        "float backDot = pow(clamp(dot(-dV, dSun), 0.0, 1.0), 2.8);",
        "float rimLit = clamp(dot(normal, dSun) * 0.5 + 0.5, 0.0, 1.0);",
        "gl_FragColor.rgb += diffuseColor.rgb * vec3(0.14, 0.18, 0.06) * (0.08 * rimLit + 0.16 * backDot) * uDoralSunStrength;",
        // Sunlit fronds stay olive: bright leaves lose the lime and roll off softly.
        "float leafY = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));",
        "gl_FragColor.rgb = mix(vec3(leafY) * vec3(1.06, 1.0, 0.74), gl_FragColor.rgb, 0.62) / (1.0 + 4.0 * leafY);",
        "float sunny = smoothstep(0.35, 0.95, uDoralSunStrength);", // green fronds by day, with light through those before the sun
        "gl_FragColor.rgb *= mix(vec3(1.0), vec3(1.60, 1.55, 1.30), sunny);",
        "gl_FragColor.rgb += diffuseColor.rgb * vec3(0.34, 0.40, 0.07) * (0.35 * rimLit + 1.1 * backDot) * sunny;",
        "gl_FragColor.r = mix(gl_FragColor.r, min(gl_FragColor.r, gl_FragColor.g * 0.84), sunny);",
        "gl_FragColor.rgb *= mix(1.0, 0.78, uDoralWet);",
      ].join("\n")
      : mode === "lawn"
        ? [
          // Fine multi-scale Bermuda blade grain, mowing stripes, dry earthy patches, and dark kerb soil edge (zero flat paint!).
          "vec3 dm = (vDoralWorld - vec3(-151.5, 0.334, -13.5)) * 2.4;",
          "float stripe = sin((dm.x * 0.93 + dm.z * 0.37) * 1.15);",
          "float clump = doralNoise(dm.xz * 0.45) * 0.50 + doralNoise(dm.xz * 2.2) * 0.30 + doralNoise(dm.xz * 14.0) * 0.20;",
          "float drySpot = smoothstep(0.58, 0.88, doralNoise(dm.xz * 0.22 + 7.3));",
          "gl_FragColor.rgb *= (0.90 + 0.11 * stripe) * (0.72 + 0.52 * clump);",
          "gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(1.24, 1.04, 0.58), drySpot * 0.44);",
          "float driveDist = min(abs(abs(dm.z) - 5.3) + step(dm.x, 12.0) * 12.0, abs(length(dm.xz) - 15.4));",
          "float kerbSoft = 1.0 - smoothstep(0.0, 1.85 + 0.55 * clump, driveDist);",
          "gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.42, 0.36, 0.24), kerbSoft * 0.78);",
          "gl_FragColor.rgb *= mix(1.0, 0.72, uDoralWet);",
        ].join("\n")
        : mode === "glass"
          ? [
            // Architectural glass: sunlit panes reflect saturated Miami blue sky (#3f82c4) & palms over warm drapes;
            // shaded under-canopy doors sit dark obsidian glass; night reveals warm golden interior chandeliers.
            "vec3 gV = normalize(vViewPosition);",
            "float fres = pow(1.0 - max(dot(normalize(normal), gV), 0.0), 2.4);",
            "vec3 gW = (vDoralWorld - vec3(-151.5, 0.334, -13.5)) * 2.4;",
            "float inPorte = (1.0 - smoothstep(-15.5, -12.0, gW.x)) * smoothstep(-13.8, -9.5, gW.z) * (1.0 - smoothstep(10.5, 14.8, gW.z)) * (1.0 - smoothstep(4.8, 7.4, gW.y));",
            "float inWelcomePorch = step(gW.x, -120.0);",
            "float inCanopy = max(inPorte, inWelcomePorch);",
            "float palmHint = smoothstep(0.42, 0.74, doralNoise(gW.zy * 0.42 + vec2(0.2, 1.4)));",
            "float drapeFold = 0.5 + 0.5 * sin(gW.z * 9.5 + gW.x * 4.0);",
            "vec3 skyRefl = mix(vec3(0.04, 0.24, 0.68), vec3(0.14, 0.18, 0.22), uDoralWet * 0.75);",
            "skyRefl = mix(vec3(0.62, 0.47, 0.42), skyRefl, smoothstep(0.30, 0.90, uDoralSunStrength));",
            "skyRefl = mix(skyRefl, vec3(0.03, 0.11, 0.04), palmHint * 0.48);",
            "vec3 warmCurtain = mix(vec3(0.05, 0.03, 0.015), vec3(0.32, 0.19, 0.08), drapeFold) * (0.45 + 2.1 * (1.0 - uDoralSunStrength));",
            "vec3 sunlitGlass = mix(warmCurtain, skyRefl * (0.14 + 0.86 * uDoralSunStrength), clamp(0.40 + fres * 0.50, 0.0, 0.90) * (0.25 + 0.75 * uDoralSunStrength));",
            "vec3 shadedDoor = mix(vec3(0.005, 0.006, 0.006) + warmCurtain * (0.025 + 1.15 * (1.0 - uDoralSunStrength)), vec3(0.028, 0.036, 0.032) + skyRefl * 0.05, fres * 0.45);",
            "gl_FragColor.rgb = mix(sunlitGlass, shadedDoor, inCanopy);",
            "gl_FragColor.a = mix(0.84, 0.96, inCanopy);",
          ].join("\n")
          : mode === "arrival_plant" ? (/bermuda/i.test(mat.name) ? ARRIVAL_LAWN : LEAFY.test(mat.name) ? ARRIVAL_LEAVES : /house_soffit/i.test(mat.name) ? ARRIVAL_CEILING : /house_floor/i.test(mat.name) ? ARRIVAL_FLOOR : ARRIVAL_PLANT)
          : mode === "arrival_road" ? ARRIVAL_ROAD
          : mode === "fountain_stone" ? FOUNTAIN_STONE
          : mode === "room_glass" ? ROOM_GLASS
          : mode === "paving"
            ? COURT_STONE
            : mode === "arch"
            ? [
              // Warm golden-amber shaded cavern beneath Porte-Cochere roof (always active so light-evening porch reads warm shaded taupe!)
              "vec3 am = (vDoralWorld - vec3(-151.5, 0.334, -13.5)) * 2.4;",
              "float inX = smoothstep(-50.0, -45.0, am.x) * (1.0 - smoothstep(-15.2, -10.6, am.x));",
              "float inZ = smoothstep(-16.5, -12.0, am.z) * (1.0 - smoothstep(12.0, 16.5, am.z));",
              "float underRoof = 1.0 - smoothstep(4.2, 4.95, am.y);",
              "float cavern = inX * inZ * underRoof;",
              "float deep = smoothstep(-12.5, -24.5, am.x) * cavern;",
              "vec3 shadeTint = mix(vec3(0.56, 0.42, 0.28), vec3(0.14, 0.09, 0.05), uDoralSunStrength);",
              "gl_FragColor.rgb *= mix(vec3(1.0), shadeTint, clamp(cavern * 0.72 + deep * 0.30, 0.0, 0.90));",
              "gl_FragColor.rgb += vec3(0.06, 0.032, 0.008) * deep * (1.0 - uDoralSunStrength * 0.65);",
              "float inWelPorch = step(am.x, -120.0) * smoothstep(-13.2, -14.8, am.z) * uDoralSunStrength;",
              "float welTop = smoothstep(2.6, 3.65, am.y) * inWelPorch;",
              "gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.68, 0.56, 0.52), inWelPorch * 0.45);",
              "gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.46, 0.28, 0.24), welTop * 0.78);",
              "if (uDoralWet > 0.02) {",
              "  float puddle = smoothstep(0.32, 0.70, doralNoise(am.xz * 0.38)) * (1.0 - smoothstep(0.08, 0.55, am.y));",
              "  float ripple = sin(length(fract(am.xz * 1.15) - 0.5) * 32.0 - uDoralClock * 8.0) * 0.5 + 0.5;",
              "  float damp = uDoralWet * (1.0 - cavern * 0.65);",
              "  gl_FragColor.rgb *= mix(1.0, 0.52, damp);",
              "  vec3 wV = normalize(vViewPosition);",
              "  float wFres = pow(1.0 - max(dot(normalize(normal), wV), 0.0), 2.4);",
              "  vec3 wetTint = mix(vec3(0.34, 0.40, 0.48), vec3(0.42, 0.28, 0.14), 1.0 - uDoralSunStrength);",
              "  gl_FragColor.rgb += wetTint * damp * (0.14 + 0.78 * puddle * wFres + 0.12 * puddle * ripple);",
              "}",
            ].join("\n")
            : "";

    const encodeBlock = [
      "if (uDoralEncodeOffscreen > 0.5) {",
      "  gl_FragColor.rgb = doralFilmInput(doralLinearToSrgb(doralAgx(gl_FragColor.rgb * uDoralExposure)));",
      "}",
    ].join("\n");

    const varyingDecl = inPlace ? "varying vec3 vDoralWorld;\n" : "";
    let frag = injectDoralGiLighting(shader.fragmentShader, useLm, useVertexGi, lampColour);
    if (/house_stucco|proshop_cream|welcome_cream_stucco/i.test(mat.name)) {
      frag = frag.replace("#include <map_fragment>", "#ifdef USE_MAP\n diffuseColor.rgb *= mix(vec3(.81,.784,.733), texture2D(map, vMapUv).rgb, .055);\n#endif");
    } else if (mode === "arrival_road" || mode === "paving" || /house_floor/i.test(mat.name)) {
      // Retain a trace of the aggregate without baking the old cracks into the slab joints.
      frag = frag.replace("#include <map_fragment>", `#ifdef USE_MAP
        diffuseColor.rgb *= mix(vec3(${mode === "arrival_road" ? "0.28" : "0.47"}), texture2D(map, vMapUv).rgb, 0.10);
        #endif`);
    }
    if (mode === "vehicle") frag = frag.replace("#include <lights_fragment_end>", GREY_REFLECTION);
    if (matteNoSpec) {
      frag = frag.replace(
        "#include <lights_fragment_end>",
        "#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.04;\nreflectedLight.indirectSpecular *= 0.04;",
      );
    }
    shader.fragmentShader =
      varyingDecl +
      "uniform vec3 uDoralSunDir;\nuniform float uDoralSunStrength;\nuniform float uDoralWet;\nuniform float uDoralClock;\nuniform float uDoralEncodeOffscreen;\nuniform float uDoralExposure;\n" +
      DORAL_GI_UNIFORM_DECLS +
      DORAL_AGX_SRGB_GLSL +
      frag.replace(
        "#include <dithering_fragment>",
        modeBlock + "\n" + finish + (/carpet/i.test(mat.name) ? CARPET_AT_NIGHT : "") + encodeBlock + "\n#include <dithering_fragment>",
      );
  };
  mat.customProgramCacheKey = () => `doral-pbr-${mode}-${matteNoSpec ? "m" : "s"}-${useLm ? "lm" : useVertexGi ? "vgi" : "std"}-${lampColour}-${/carpet/i.test(mat.name)}-${/bermuda/i.test(mat.name)}-${LEAFY.test(mat.name)}-${/house_(soffit|floor|stucco)|proshop_(cream)|welcome_cream_(stucco)/i.exec(mat.name)?.[0]}-${finish.length}-v23`;
}
