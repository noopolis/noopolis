// The materials of the building renderer. They share one program (the city shader: vertex colours,
// daylight, lamps, instanced bodies and weather) and differ in uniforms and GPU state; backdrop facades
// use a variant that draws windows (facade-shader.ts) and a map's ground one that draws its paving
// (ground-shader.ts). Every lit surface reads the map's baked night light (light-chunks.ts). Draw order is
// the frame's order, so every material is opaque to three.js and blends through CustomBlending.
import {
  AlwaysDepth, AlwaysStencilFunc, ConstantAlphaFactor, CustomBlending, DoubleSide, EqualDepth, EqualStencilFunc, FrontSide, GLSL3, KeepStencilOp, LessEqualDepth,
  NoBlending, NotEqualStencilFunc, OneFactor, OneMinusConstantAlphaFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, ReplaceStencilOp, SrcAlphaFactor, ZeroFactor,
  type BufferGeometry, type ShaderMaterialParameters, type Texture, type WebGLRenderer,
} from "three";
import { ancientTexture } from "./ancient-texture.ts"; import { POMPEII_DETAILED } from "./ancient-ground-chunks.ts";
import { FallenLeaves } from "./fallen-leaves.ts"; import { facadeDetailedFragmentShader, facadeDetailedVertexShader, facadeFragmentShader, facadeVertexShader } from "./facade-shader.ts";
import {
  groundDetailedFragmentShader, groundFragmentShader, groundTerrainDetailedFragmentShader,
  groundTerrainFragmentShader, groundTerrainVertexShader, groundVertexShader,
} from "./ground-shader.ts";
import type { DetailedTextures } from "./detailed-textures.ts";
import { paintingMaterial, PaintingSurfaces, type PaintingAtlasSpec } from "./painting-surfaces.ts";
import { PhotoFacadeSurfaces } from "./photo-facade-surfaces.ts";
import type { PhotoFacadeTier } from "./photo-facade-plan.ts";
import type { PhotoFacadeAtlasSpec } from "./photo-facade-types.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";
import { vertexShader } from "./scene-vertex.ts";
import type { LayerDraw, OpenWindows, SceneLighting, WaterFrame } from "./scene-frame.ts";
import { OpenWindowTexture } from "./open-window-texture.ts";
import { ROOM_LIGHTS, roomLightOf, type RoomLight } from "./room-light.ts"; import { WAKES } from "./water-chunks.ts";
import { ModelSurfaces, surfaceFragment } from "./model-surfaces.ts";
import { anchorLod } from "./lod-mask.ts"; import { FadedMaterialPool } from "./faded-material-pool.ts";
import { qualityProfile } from "./quality.ts";
import type { LightTexture } from "./lamp-field.ts";
import { cinematicLighting } from "../../core/index.ts"; import { lamplight } from "../layout/index.ts";
// How strongly a ghost's faces and contour show and blend: over what is drawn, writing no depth.
const GHOST_FILL = 0.09, GHOST_LINES = 0.22;
const GHOST_BLEND = {
  blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor,
  blendDstAlpha: OneMinusSrcAlphaFactor, depthWrite: false,
} as const;

// A model at full opacity, its depth alone, or its colour blended over the depth it laid down.
export type ModelPass = "solid" | "depth" | "blend";
export type IndoorMode = boolean | "enclosed" | "grounds";
interface Uniform<T> { value: T }
// The sky's uniforms (sky-draws.ts), shared by every material that draws a lit surface.
export type SkyUniforms = Readonly<Record<string, Uniform<unknown>>>;

// Seasonal vegetation greenness from day of year (0 dormant winter, 1 full summer foliage).
export function seasonGreenOf(day: number | undefined): number {
  if (day === undefined || !Number.isFinite(day)) return 1;
  const d = ((Math.round(day) - 1) % 365 + 365) % 365 + 1;
  const smooth = (t: number): number => {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  };
  if (d < 85) return 0;
  if (d < 135) return smooth((d - 85) / 50);
  if (d < 290) return 1;
  if (d < 335) return 1 - smooth((d - 290) / 45);
  return 0;
}

export class SceneMaterials {
  private readonly gain: Uniform<number[]> = { value: [1, 1, 1] };
  private readonly buildings = { value: 0 };
  private readonly glow: Uniform<number> = { value: 0 };
  private readonly facadeModeUniform: Uniform<number> = { value: 0 };
  private readonly open = new OpenWindowTexture();
  private readonly fixed = new Map<string, RawShaderMaterial>();
  private readonly blends: RawShaderMaterial[] = []; private usedBlends = 0;
  private readonly surfaces = new ModelSurfaces();
  private readonly paintingSurfaces = new PaintingSurfaces();
  private readonly photoFacadeSurfaces = new PhotoFacadeSurfaces();
  private readonly surfaceBlends: RawShaderMaterial[] = []; private usedSurfaces = 0;
  private readonly fadedPool = new FadedMaterialPool();
  private cityDefine: "ANCIENT_ONLY" | "MODERN_ONLY" | null = null; private roofPhotoActive = false;
  villaWindow: string | undefined; roofTiles: string | undefined; groundPatch: ((source: string) => string) | undefined;
  private readonly rooms = new WeakMap<Float32Array, RoomLight | null>();
  private readonly sky: SkyUniforms;
  private readonly light = {
    beacons: { value: new Float32Array(16) },
    lightMap: { value: null as Texture | null }, lightFrame: { value: [0, 0, 0, 0] }, lightOn: { value: 0 }, lightFloor: { value: 0 }, lightRise: { value: 0 },
    lightSources: { value: [0, 0] }, lightAccent: { value: [1, 0.07, 0.16] }, viewAway: { value: [0, -1] }, viewTilt: { value: Math.PI / 4 },
    roomLights: { value: new Float32Array(ROOM_LIGHTS * 4) }, roomCount: { value: 0 },
    viewEye: { value: [0, 0, 0, 0] }, waterClock: { value: 0 }, waterWakes: { value: new Float32Array(WAKES * 4) },
    ancientMaterial: { value: 0 }, ancientTile: { value: null as Texture | null }, materialPass: { value: 0 }, seasonGreen: { value: 1 }, closeLook: { value: 0 }, amsterdamWater: { value: 0 },
    lampField: { value: null as Texture | null }, lampFrame: { value: [0, 0, 0, 0] }, lampRise: { value: 0 }, nightLamp: { value: [...lamplight] as number[] }, streetNight: { value: 0 },
  };
  readonly fallen = new FallenLeaves(); private readonly detail = {
    detailAmount: { value: 0 }, detailAlb: { value: null as Texture | null }, detailNrm: { value: null as Texture | null }, viewFront: { value: [0, 0.707, 0.707] }, ...this.fallen.uniforms,
  };

  constructor(sky: SkyUniforms = {}) {
    this.sky = { eyeDepth: { value: [1, 0, 0] }, ...sky, ...this.light };
  }

  cityUniforms(): SkyUniforms { return { daylightGain: this.gain, nightGlow: this.glow, ...this.sky }; } // For person-glb-light.ts.
  // Starts a frame: pooled blend materials are handed out again from the first. `away` is the way the view looks,
  // flat on the ground, `tilt` how far it looks down (radians over the horizon) and `eye` where a perspective eye stands.
  begin(lighting: SceneLighting, away: readonly [number, number] = [0, -1], tilt = Math.PI / 4, front?: readonly [number, number, number],
    eye?: readonly number[]): void {
    this.light.viewEye.value = eye ? [eye[0] ?? 0, eye[1] ?? 0, eye[2] ?? 0, 1] : [0, 0, 0, 0];
    this.light.materialPass.value = cinematicLighting() ? 1 : 0;
    this.buildings.value = this.light.materialPass.value || (lighting.sun?.buildingLight ?? 0);
    this.gain.value = [...lighting.gain];
    this.glow.value = lighting.glow;
    this.light.seasonGreen.value = 1;
    this.light.amsterdamWater.value = 0;
    this.light.beacons.value.fill(0);
    if (lighting.beacons) this.light.beacons.value.set(lighting.beacons);
    this.light.viewAway.value = [...away];
    this.light.viewTilt.value = tilt;
    if (front) this.detail.viewFront.value = [...front];
    this.usedBlends = 0;
    this.usedSurfaces = 0;
    this.fadedPool.begin();
  }

  detailWith(textures: DetailedTextures | null, amount: number, detailed: boolean): void {
    this.detail.detailAlb.value = textures?.albedo ?? null; this.light.closeLook.value = detailed ? 1 : 0;
    this.detail.detailNrm.value = textures?.normal ?? null; this.detail.detailAmount.value = amount;
  }

  // The water's clock and the boats whose wakes it draws (none when the frame has no water).
  waterWith(water: WaterFrame | null | undefined): void {
    const wakes = this.light.waterWakes.value;
    wakes.fill(0);
    if (water) wakes.set(water.wakes.subarray(0, wakes.length));
    this.light.waterClock.value = water?.clock ?? 0;
  }

  // The night light every lit surface reads after dusk, or none (by day no surface samples it).
  lightWith(light: LightTexture | null): void {
    const { lightMap, lightFrame, lightOn, lightFloor, lightSources, lightAccent } = this.light;
    lightMap.value = light?.texture ?? null;
    lightOn.value = light && this.glow.value > 0 ? 1 : 0;
    this.light.lampField.value = light?.lamps?.texture ?? null; this.light.streetNight.value = light?.lamps && !light.rise ? 1 : 0;
    if (light?.lamps) this.light.lampFrame.value = light.lamps.frame.map((n, i) => i < 2 ? n : 1 / n);
    if (!light) return;
    lightFrame.value = light.frame.map((n, i) => i < 2 ? n : 1 / n);
    lightFloor.value = light.floor; this.light.lightRise.value = light.rise ?? 0; this.light.lampRise.value = light.lamps?.rise ?? 0; this.light.nightLamp.value = [...(light.lamp ?? lamplight)];
    lightSources.value = [...light.sources];
    lightAccent.value = [...(light.accent ?? [1, 0.07, 0.16])];
  }

  // The lights of the room a cutaway opens (its indoor layer, room-light.ts), worked out once per model, or none: its
  // inside then takes the even indoor light.
  roomWith(layers: readonly LayerDraw[]): void {
    const inside = layers.find((layer) => layer.indoor)?.vertices;
    const ancient = this.light.ancientMaterial.value > 0.5;
    let room: RoomLight | null = null;
    if (inside instanceof Float32Array) {
      room = this.rooms.get(inside) ?? null;
      if (!this.rooms.has(inside)) this.rooms.set(inside, room = roomLightOf(inside, ancient));
    }
    this.light.roomCount.value = room?.count ?? 0;
    if (room) this.light.roomLights.value.set(room.lights);
  }

  // A map's ground: drawn first, the top layer first, each pixel taken by the first surface that reaches it
  // (stencil bit 1), whatever its depth, and writing the depth everything after tests against.
  ground(detailed = false, smallBrick = detailed && this.light.amsterdamWater.value > 0, patch = detailed ? this.groundPatch : undefined): RawShaderMaterial {
    return this.cached(detailed ? "ground/" + (patch ? "patched" : smallBrick ? "detailed/brick" : "detailed") + this.night(true) : "ground", () => this.flatGround(detailed, {
      depthFunc: AlwaysDepth, stencilFunc: NotEqualStencilFunc, stencilRef: 1, stencilFuncMask: 1, stencilZPass: ReplaceStencilOp,
    }, smallBrick, patch));
  }

  // Water sunk below its quays (city.json canals) takes its pixels at street level as the ground does but draws nothing
  // there, marking them (stencil bit 2) as the opening down to the water drawn at its own depth after (groundSunken).
  groundHole(): RawShaderMaterial {
    return this.cached("ground/hole", () => this.flatGround(false, {
      colorWrite: false, depthWrite: false, depthFunc: AlwaysDepth,
      stencilFunc: NotEqualStencilFunc, stencilRef: 3, stencilFuncMask: 1, stencilWriteMask: 3, stencilZPass: ReplaceStencilOp,
    }));
  }

  // The sunken water itself, depth tested, only through the openings its holes marked (and never in a cutaway's), or `open` to an eye below the street.
  groundSunken(detailed = false, open = false): RawShaderMaterial {
    return this.cached((detailed ? "ground/sunken/detailed" + this.night(true) : "ground/sunken") + (open ? "/open" : ""), () => this.flatGround(detailed, {
      depthFunc: LessEqualDepth, stencilFunc: open ? NotEqualStencilFunc : EqualStencilFunc, stencilRef: open ? 1 : 2, stencilFuncMask: open ? 1 : 2, stencilWriteMask: 0,
      stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: KeepStencilOp,
    }));
  }

  private flatGround(detailed: boolean, state: ShaderMaterialParameters, smallBrick = false, patch = (source: string): string => source): RawShaderMaterial {
    return new RawShaderMaterial({
      vertexShader: groundVertexShader, fragmentShader: patch(detailed ? groundDetailedFragmentShader : groundFragmentShader), glslVersion: GLSL3,
      defines: { ...this.defines(detailed), ...(smallBrick ? { SMALL_BRICK: 1 } : {}) },
      uniforms: { daylightGain: this.gain, nightGlow: this.glow, ...this.sky, ...(detailed ? this.detail : {}) },
      side: DoubleSide, transparent: false, blending: NoBlending, stencilWrite: true, ...state,
    });
  }
  /** Water of a pool: the ground's own, with `seen` (0 to 1) of what was drawn under it left to see. */
  pool(detailed: boolean, seen: number): RawShaderMaterial { return Object.assign(this.groundTerrain(detailed, "/pool"), { blending: CustomBlending, blendSrc: ConstantAlphaFactor, blendDst: OneMinusConstantAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, blendAlpha: 1 - seen }); }
  groundTerrain(detailed = false, use = ""): RawShaderMaterial {
    return this.cached((detailed ? "ground-terrain/detailed" + this.night(true) : "ground-terrain") + use, () => new RawShaderMaterial({
      vertexShader: groundTerrainVertexShader,
      fragmentShader: detailed ? groundTerrainDetailedFragmentShader : groundTerrainFragmentShader,
      glslVersion: GLSL3, defines: this.defines(detailed),
      uniforms: { daylightGain: this.gain, nightGlow: this.glow, ...this.sky, ...(detailed ? this.detail : {}) },
      side: DoubleSide, depthFunc: LessEqualDepth, depthWrite: true, transparent: false, blending: NoBlending,
      stencilWrite: true, stencilFunc: NotEqualStencilFunc, stencilRef: 1,
      stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: KeepStencilOp,
    }));
  }

  stencilMask(ref: 0 | 1): RawShaderMaterial {
    return this.cached("stencil/" + ref, () => {
      const m = this.create({ colorWrite: false, depthWrite: false, depthFunc: AlwaysDepth });
      m.stencilWrite = true; m.stencilFunc = AlwaysStencilFunc; m.stencilRef = ref; m.stencilZPass = ReplaceStencilOp;
      return m;
    });
  }

  setFacadeMode(mode: number, open?: OpenWindows | null): void {
    this.facadeModeUniform.value = mode;
    this.open.set(open);
  }

  setAncientMaterial(profile: number, detailed = false): void {
    this.light.ancientMaterial.value = detailed && profile === 3 ? POMPEII_DETAILED : profile;
    if (profile > 0) this.light.ancientTile.value ??= ancientTexture();
  }
  setAmsterdamSurface(active: boolean, day?: number): void {
    this.light.amsterdamWater.value = active ? 1 : 0;
    this.light.seasonGreen.value = active ? seasonGreenOf(day) : 1;
  }
  setRoofPhotos(active: boolean): void { this.roofPhotoActive = active; }
  setSceneMode(ancient: boolean): void {
    const define = this.cityDefine = ancient ? "ANCIENT_ONLY" : "MODERN_ONLY";
    for (const [key, material] of this.fixed) {
      if (!key.startsWith("painting/") && !material.defines?.["AUTHORED_SURFACE"]) material.defines = { ...material.defines, [define]: 1 };
    }
  }
  warmAncient(renderer: WebGLRenderer): void { renderer.initTexture(this.light.ancientTile.value ??= ancientTexture()); }
  model(traffic: boolean, pass: ModelPass, alpha = 1, indoor: IndoorMode = false, skin = false): RawShaderMaterial {
    if (pass === "blend") return this.blend(EqualDepth, traffic, alpha, indoor);
    const mode = indoor === "grounds" ? "/grounds" : indoor === "enclosed" ? "/enclosed" : indoor ? "/indoor" : "";
    const still = !traffic && pass === "solid" && (!indoor || indoor === "grounds");
    return this.cached(traffic + "/" + pass + mode + (skin ? "/skin" : "") + this.night(still) + this.roofPhotos(still), () => {
      const material = this.create(pass === "depth" ? { colorWrite: false } : {});
      if (still) material.defines = { ...material.defines, ...this.defines(true), STATIC_EXTERIOR: 1, ...(indoor === "grounds" && { RESORT_GROUNDS: 1, ...(this.roofTiles && { ROOF_TILES: this.roofTiles }) }), ...(this.roofPhotoActive && { ROOF_PHOTOS: 1 }) };
      if (traffic && pass === "solid" && !skin) material.defines = { ...material.defines, UNSKINNED: 1 };
      this.set(material, { trafficPass: traffic, indoorPass: indoor === "enclosed" ? -1 : indoor === true ? 1 : 0 });
      return material;
    });
  }

  // Only solid skinned draws need a dedicated variant. Blends and depth keep the shared pose shader.
  instances(pass: ModelPass, alpha: number, compressed: boolean): (part: BufferGeometry) => RawShaderMaterial {
    const plain = this.model(true, pass, alpha);
    let authored: RawShaderMaterial | undefined, posed: RawShaderMaterial | undefined, portrait: RawShaderMaterial | undefined;
    return (part) => {
      if (pass === "solid" && part.hasAttribute("bones")) return part.hasAttribute("surface")
        ? portrait ??= this.surface(pass, alpha, compressed, true) : posed ??= this.model(true, pass, alpha, false, true);
      return part.hasAttribute("surface") ? authored ??= this.surface(pass, alpha, compressed) : plain;
    };
  }

  warmSurfaces(renderer: WebGLRenderer): Promise<void> {
    return qualityProfile().tier === "low" ? Promise.resolve() : this.surfaces.warm(renderer);
  }

  surface(pass: ModelPass, alpha = 1, compressed?: boolean, skin = false): RawShaderMaterial {
    if (pass === "depth" || qualityProfile().tier === "low") return this.model(true, pass, alpha, false, skin);
    if (compressed !== undefined) this.surfaces.prepare(compressed);
    const make = (): RawShaderMaterial => {
      const material = this.create(pass === "blend" ? { ...GHOST_BLEND, depthFunc: EqualDepth, depthWrite: true } : {});
      material.defines = { AUTHORED_SURFACE: 1 };
      if (pass === "solid") material.defines[skin ? "PORTRAIT" : "UNSKINNED"] = 1;
      material.fragmentShader = "precision highp float;\n" + surfaceFragment + sceneFragmentShader;
      Object.assign(material.uniforms, this.surfaces.uniforms);
      this.set(material, { trafficPass: true });
      return material;
    };
    if (pass === "solid") return this.cached(skin ? "portrait" : "authored", make);
    const material = this.surfaceBlends[this.usedSurfaces++] ??= make();
    this.set(material, { opacity: alpha });
    return material;
  }

  // The buildings in front of an opened one: soft see-through volumes over everything drawn, writing no depth,
  // and (`lines`) subtle contours that fade away near the camera.
  ghost(lines = false, opacity?: number): RawShaderMaterial {
    const material = this.cached("ghost/" + lines, () => {
      const created = this.create({ ...GHOST_BLEND });
      this.set(created, { opacity: lines ? GHOST_LINES : GHOST_FILL, sunReceive: 0 });
      return created;
    });
    if (opacity !== undefined) this.set(material, { opacity });
    return material;
  }
  wash(alpha: number): RawShaderMaterial { return this.blend(LessEqualDepth, false, alpha); }

  // Weather: pass 1 draws solid particles (closed shells cull their back faces), pass 2 blends the rest
  // without writing depth. Weather carries its final colour, so its daylight gain stays neutral.
  weather(pass: 1 | 2, closed = false): RawShaderMaterial {
    return this.cached("weather/" + pass + "/" + closed, () => {
      const material = this.create(pass === 1 ? { side: closed ? FrontSide : DoubleSide } : {
        blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor, depthWrite: false,
      });
      material.uniforms.daylightGain = { value: [1, 1, 1] };
      this.set(material, { atmospherePass: pass, sunReceive: 0 });
      return material;
    });
  }

  // Backdrop walls with their windows drawn by the shader, under daylight and night glow: solid, or a faint ghost.
  facade(ghost = false, detailed = false, block = false, mirror = false): RawShaderMaterial {
    return this.cached((detailed ? "facade/detailed/" : "facade/") + ghost + this.night(detailed) + (block ? "/block" : "") + (mirror ? "/mirror" : "") + (detailed && this.villaWindow ? "/villa" : ""), () => new RawShaderMaterial({
      defines: { ...this.defines(detailed), ...(block ? { BLOCK_ROOFS: 1 } : {}), ...(mirror ? { HOUSE_MIRROR: 1 } : {}), ...(detailed && this.villaWindow && { VILLA_WINDOW: this.villaWindow }) },
      vertexShader: detailed ? facadeDetailedVertexShader : facadeVertexShader, fragmentShader: detailed ? facadeDetailedFragmentShader : facadeFragmentShader, glslVersion: GLSL3,
      uniforms: {
        daylightGain: this.gain, nightGlow: this.glow, opacity: { value: ghost ? GHOST_FILL : 1 }, lodFade: { value: 1 }, cutHeight: { value: 1e9 },
        facadeMode: this.facadeModeUniform, ...this.open.uniforms, ...this.sky, materialPass: this.buildings, ...(detailed ? this.detail : {}),
      },
      side: DoubleSide, depthFunc: LessEqualDepth, transparent: false, ...ghost ? GHOST_BLEND : { blending: NoBlending },
    }));
  }

  // Only a split batch needs per-instance dither. Near models keep the
  // ordinary uniform tile fade, even when another batch uses cards.
  split(source: RawShaderMaterial): RawShaderMaterial {
    return this.cached(source.uuid + "/split", () => {
      const material = source.clone();
      material.uniforms = { ...source.uniforms };
      anchorLod(material);
      material.defines = { ...source.defines, INSTANCE_FADE: 1 };
      return material;
    });
  }

  // A solid model or facade material drawing a share of a crossfading tile's pixels (lodFade, shader-chunks.ts): the
  // same program and uniforms but its own lodFade, pooled per frame so stale fade steps never accumulate.
  faded(source: RawShaderMaterial, share: number): RawShaderMaterial {
    return this.fadedPool.get(source, share);
  }

  /** Number of live materials held across fixed, blend, and faded pools. */
  materialCount(): number {
    return this.fixed.size + this.blends.length + this.surfaceBlends.length + this.fadedPool.size();
  }

  ensurePaintings(renderer: WebGLRenderer, spec: PaintingAtlasSpec, needsArt = true): void { this.paintingSurfaces.ensure(renderer, spec, needsArt); }
  paintingsPending(): boolean { return this.paintingSurfaces.pending(); }
  painting(decal: boolean): RawShaderMaterial { return this.cached("painting/" + decal, () => paintingMaterial(decal, { daylightGain: this.gain, nightGlow: this.glow, ...this.sky, ...this.paintingSurfaces.uniforms })); }
  configurePhotoFacades(spec: PhotoFacadeAtlasSpec | null, ready?: Set<string>): void { this.photoFacadeSurfaces.configure(spec, ready); }
  keepPhotoFacades(at: readonly [number, number], sharp: boolean): ReadonlyMap<string, PhotoFacadeTier> { return this.photoFacadeSurfaces.keep(at, sharp); }
  photoFacadesPending(): boolean { return this.photoFacadeSurfaces.pending(); }
  photoFacade(zone: string, renderer: WebGLRenderer, wantFull: boolean): RawShaderMaterial | null { return this.photoFacadeSurfaces.materialFor(zone, renderer, { daylightGain: this.gain, nightGlow: this.glow, ...this.sky, ...this.detail }, wantFull, !!this.night(true)); }

  dispose(): void {
    for (const material of [...this.fixed.values(), ...this.blends, ...this.surfaceBlends]) material.dispose();
    this.fadedPool.dispose();
    this.surfaces.dispose(); this.paintingSurfaces.dispose(); this.photoFacadeSurfaces.dispose(); this.open.dispose(); this.fallen.dispose();
    this.light.ancientTile.value?.dispose(); this.light.ancientTile.value = null;
    this.surfaceBlends.length = 0; this.fixed.clear(); this.blends.length = 0;
  }

  // A pooled blend material, handed out once per frame so each draw keeps its own opacity.
  private blend(depthFunc: typeof EqualDepth | typeof LessEqualDepth, traffic: boolean, alpha: number, indoor: IndoorMode = false): RawShaderMaterial {
    const material = (this.blends[this.usedBlends++] ??= this.create({
      blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
    }));
    material.depthFunc = depthFunc;
    this.set(material, { trafficPass: traffic, opacity: alpha, indoorPass: indoor === "enclosed" ? -1 : indoor === true ? 1 : 0 });
    return material;
  }

  // The Detailed look draws its night with programs of its own, once the lamps' field is there (lamp-field.ts).
  private night(detailed: boolean): "" | "/night" { return detailed && this.light.lampField.value ? "/night" : ""; }
  private roofPhotos(still: boolean): "" | "/roof-photos" { return still && this.roofPhotoActive ? "/roof-photos" : ""; }
  private defines(detailed: boolean): Record<string, number> { return { ...(this.cityDefine && { [this.cityDefine]: 1 }), ...(this.night(detailed) && { NIGHT_LAMPS: 1 }) }; }
  private cached(key: string, make: () => RawShaderMaterial): RawShaderMaterial {
    let m = this.fixed.get(key); if (!m) this.fixed.set(key, (m = make())); return m;
  }
  private set(material: RawShaderMaterial, values: Readonly<Record<string, number | boolean>>): void {
    for (const [name, value] of Object.entries(values)) { const u = material.uniforms[name]; if (u) u.value = value; }
  }
  private create(state: Partial<Pick<RawShaderMaterial, "depthFunc" | "blending" | "blendSrc" | "blendDst" | "blendSrcAlpha" |
    "blendDstAlpha" | "colorWrite" | "depthWrite" | "side">>): RawShaderMaterial {
    const material = new RawShaderMaterial({
      vertexShader, fragmentShader: sceneFragmentShader, glslVersion: GLSL3,
      ...(this.cityDefine ? { defines: { [this.cityDefine]: 1 } } : {}),
      uniforms: {
        daylightGain: this.gain, nightGlow: this.glow, sunReceive: { value: 1 }, cutHeight: { value: 1e9 },
        opacity: { value: 1 }, trafficPass: { value: false }, atmospherePass: { value: 0 }, indoorPass: { value: 0 }, lodFade: { value: 1 },
        ...this.sky, materialPass: this.buildings,
      },
      side: DoubleSide, blending: NoBlending, depthFunc: LessEqualDepth, transparent: false,
    });
    Object.assign(material, state);
    Object.assign(material.defaultAttributeValues, { particleAlpha: [1] });
    return material;
  }
}
