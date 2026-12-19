// The materials of the building renderer. They share one program (the city shader: vertex colours,
// daylight, lamps, instanced bodies and weather) and differ in uniforms and GPU state; backdrop facades
// use a variant that draws windows (facade-shader.ts) and a map's ground one that draws its paving
// (ground-shader.ts). Every lit surface reads the map's baked night light (light-chunks.ts). Draw order is
// the frame's order, so every material is opaque to three.js and blends through CustomBlending.
import {
  AlwaysDepth, AlwaysStencilFunc, CustomBlending, DoubleSide, EqualDepth, EqualStencilFunc, FrontSide, GLSL3, KeepStencilOp, LessEqualDepth,
  NoBlending, NotEqualStencilFunc, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, ReplaceStencilOp, SrcAlphaFactor,
  type BufferGeometry, type ShaderMaterialParameters, type Texture, type WebGLRenderer,
} from "three";
import { ancientTexture } from "./ancient-texture.ts";
import { facadeDetailedFragmentShader, facadeFragmentShader, facadeVertexShader } from "./facade-shader.ts";
import {
  groundDetailedFragmentShader, groundFragmentShader, groundTerrainDetailedFragmentShader,
  groundTerrainFragmentShader, groundTerrainVertexShader, groundVertexShader,
} from "./ground-shader.ts";
import type { DetailedTextures } from "./detailed-textures.ts";
import { paintingMaterial, PaintingSurfaces, type PaintingAtlasSpec } from "./painting-surfaces.ts";
import { sceneFragmentShader, sceneInkShader, skyVertexChunk, trafficAttributes } from "./shader-chunks.ts";
import { sunVertexChunk } from "./sun-chunks.ts";
import type { LayerDraw, OpenWindows, SceneLighting, WaterFrame } from "./scene-frame.ts";
import { OpenWindowTexture } from "./open-window-texture.ts";
import { ROOM_LIGHTS, roomLightOf, type RoomLight } from "./room-light.ts";
import { WAKES } from "./water-chunks.ts";
import { ModelSurfaces, surfaceFragment } from "./model-surfaces.ts";
import { qualityProfile } from "./quality.ts";

const vertexShader = `precision highp float;
in vec3 position;
in vec3 color;
in float particleAlpha;
in vec3 normal;
#ifdef AUTHORED_SURFACE
in vec4 surface;
out vec4 finish;
#endif
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
out float coverage;
out vec3 lightPoint;
// A close-up body model brings smooth vertex normals (look-smooth.ts); everything else is lit flat, face by face.
out vec3 smoothNormal;
flat out float smoothLit;
flat out float indoorLit;
flat out float isTraffic;
uniform float indoorPass;
${trafficAttributes}
${sceneInkShader}
${skyVertexChunk(true)}
${sunVertexChunk()}
void main(){
  vec3 local=trafficPass?worldPoint(position):position;
  vec4 world4=modelMatrix*vec4(local,1.0);
  vec3 world=world4.xyz;
  skyVertex(world);
  sunVertex(world);
  lightPoint=world;
  // itemRoom: 1 a lamp-lit window figure, 2 smooth close-up normals, 4 a body indoors, 8 a tree, 16 street masonry.
  bool smoothed=trafficPass && mod(floor(itemRoom*.5),2.)>.5;
  indoorLit=trafficPass ? mod(floor(itemRoom*.25),2.) : indoorPass;
  // Rigid street stone uses the same mineral texture as the city. Spare the water and bronze.
  isTraffic=trafficPass && (itemRoom<15.5 || color.b>color.r) ? 1. : 0.;
  smoothLit=smoothed?1.:0.;
  smoothNormal=smoothed?mat3(modelMatrix)*(worldPoint(position+normal*.02)-local):vec3(0.);
  coverage=particleAlpha;
#ifdef AUTHORED_SURFACE
  finish=surface;
#endif
  gl_Position=projectionMatrix*world4;
  sceneInk(color);
}`;

// How strongly a ghost's faces and its contour show, and how they blend: over what is drawn, writing no depth.
const GHOST_FILL = 0.09, GHOST_LINES = 0.22;
const GHOST_BLEND = {
  blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor,
  blendDstAlpha: OneMinusSrcAlphaFactor, depthWrite: false,
} as const;

// A model at full opacity, its depth alone, or its colour blended over the depth it laid down.
export type ModelPass = "solid" | "depth" | "blend";
export type IndoorMode = boolean | "enclosed";
interface Uniform<T> { value: T }
// The sky's uniforms (sky-draws.ts), shared by every material that draws a lit surface.
export type SkyUniforms = Readonly<Record<string, Uniform<unknown>>>;
// A map's baked night light: the texture and the ground it spans (left, near, width, depth), the ground's height and
// how high over it the lights the water mirrors shine (map-tiles.ts LightMap).
export interface LightTexture {
  texture: Texture; frame: readonly [number, number, number, number]; floor: number; sources: readonly [number, number];
  accent?: readonly [number, number, number];
}

export class SceneMaterials {
  private readonly gain: Uniform<number[]> = { value: [1, 1, 1] };
  private readonly glow: Uniform<number> = { value: 0 };
  private readonly facadeModeUniform: Uniform<number> = { value: 0 };
  private readonly open = new OpenWindowTexture();
  private readonly fixed = new Map<string, RawShaderMaterial>();
  private readonly blends: RawShaderMaterial[] = [];
  private usedBlends = 0;
  private readonly surfaces = new ModelSurfaces();
  private readonly paintingSurfaces = new PaintingSurfaces();
  private readonly surfaceBlends: RawShaderMaterial[] = [];
  private usedSurfaces = 0;
  private cityDefine: "ANCIENT_ONLY" | "MODERN_ONLY" | null = null;
  private readonly rooms = new WeakMap<Float32Array, RoomLight | null>();
  private readonly sky: SkyUniforms;
  private readonly light = {
    beacons: { value: new Float32Array(16) },
    lightMap: { value: null as Texture | null }, lightFrame: { value: [0, 0, 0, 0] }, lightOn: { value: 0 }, lightFloor: { value: 0 },
    lightSources: { value: [0, 0] }, lightAccent: { value: [1, 0.07, 0.16] }, viewAway: { value: [0, -1] }, viewTilt: { value: Math.PI / 4 },
    roomLights: { value: new Float32Array(ROOM_LIGHTS * 4) }, roomCount: { value: 0 },
    viewEye: { value: [0, 0, 0, 0] }, waterClock: { value: 0 }, waterWakes: { value: new Float32Array(WAKES * 4) },
    ancientMaterial: { value: 0 }, ancientTile: { value: null as Texture | null },
  };
  private readonly detail = {
    detailAlb: { value: null as Texture | null }, detailNrm: { value: null as Texture | null }, viewFront: { value: [0, 0.707, 0.707] },
  };

  constructor(sky: SkyUniforms = {}) {
    this.sky = { ...sky, ...this.light };
  }

  // Starts a frame: pooled blend materials are handed out again from the first. `away` is the way the view looks,
  // flat on the ground, `tilt` how far it looks down (radians over the horizon) and `eye` where a perspective eye stands.
  begin(lighting: SceneLighting, away: readonly [number, number] = [0, -1], tilt = Math.PI / 4, front?: readonly [number, number, number],
    eye?: readonly number[]): void {
    this.light.viewEye.value = eye ? [eye[0] ?? 0, eye[1] ?? 0, eye[2] ?? 0, 1] : [0, 0, 0, 0];
    this.gain.value = [...lighting.gain];
    this.glow.value = lighting.glow;
    this.light.beacons.value.fill(0);
    if (lighting.beacons) this.light.beacons.value.set(lighting.beacons);
    this.light.viewAway.value = [...away];
    this.light.viewTilt.value = tilt;
    if (front) this.detail.viewFront.value = [...front];
    this.usedBlends = 0;
    this.usedSurfaces = 0;
  }

  // Binds procedural texture arrays for the detailed look, or clears them when unused.
  detailWith(textures: DetailedTextures | null): void {
    this.detail.detailAlb.value = textures?.albedo ?? null;
    this.detail.detailNrm.value = textures?.normal ?? null;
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
    if (!light) return;
    const [left, near, width, depth] = light.frame;
    lightFrame.value = [left, near, 1 / width, 1 / depth];
    lightFloor.value = light.floor;
    lightSources.value = [...light.sources];
    lightAccent.value = [...(light.accent ?? [1, 0.07, 0.16])];
  }

  // The lights of the room a cutaway opens (its indoor layer, room-light.ts), worked out once per model, or none: its
  // inside then takes the even indoor light.
  roomWith(layers: readonly LayerDraw[]): void {
    const inside = layers.find((layer) => layer.indoor)?.vertices;
    let room: RoomLight | null = null;
    if (inside) {
      room = this.rooms.get(inside) ?? null;
      if (!this.rooms.has(inside)) this.rooms.set(inside, room = roomLightOf(inside));
    }
    this.light.roomCount.value = room?.count ?? 0;
    if (room) this.light.roomLights.value.set(room.lights);
  }

  // A map's ground: drawn first, the top layer first, each pixel taken by the first surface that reaches it
  // (stencil bit 1), whatever its depth, and writing the depth everything after tests against.
  ground(detailed = false): RawShaderMaterial {
    return this.cached(detailed ? "ground/detailed" : "ground", () => this.flatGround(detailed, {
      depthFunc: AlwaysDepth, stencilFunc: NotEqualStencilFunc, stencilRef: 1, stencilFuncMask: 1, stencilZPass: ReplaceStencilOp,
    }));
  }

  // Water sunk below its quays (city.json canals) takes its pixels at street level as the ground does but draws nothing
  // there, marking them (stencil bit 2) as the opening down to the water drawn at its own depth after (groundSunken).
  groundHole(): RawShaderMaterial {
    return this.cached("ground/hole", () => this.flatGround(false, {
      colorWrite: false, depthWrite: false, depthFunc: AlwaysDepth,
      stencilFunc: NotEqualStencilFunc, stencilRef: 3, stencilFuncMask: 1, stencilWriteMask: 3, stencilZPass: ReplaceStencilOp,
    }));
  }

  // The sunken water itself, depth tested, only through the openings its holes marked (and never in a cutaway's).
  groundSunken(detailed = false): RawShaderMaterial {
    return this.cached(detailed ? "ground/sunken/detailed" : "ground/sunken", () => this.flatGround(detailed, {
      depthFunc: LessEqualDepth, stencilFunc: EqualStencilFunc, stencilRef: 2, stencilFuncMask: 2, stencilWriteMask: 0,
      stencilFail: KeepStencilOp, stencilZFail: KeepStencilOp, stencilZPass: KeepStencilOp,
    }));
  }

  private flatGround(detailed: boolean, state: ShaderMaterialParameters): RawShaderMaterial {
    return new RawShaderMaterial({
      vertexShader: groundVertexShader, fragmentShader: detailed ? groundDetailedFragmentShader : groundFragmentShader, glslVersion: GLSL3,
      ...(this.cityDefine ? { defines: { [this.cityDefine]: 1 } } : {}),
      uniforms: { daylightGain: this.gain, nightGlow: this.glow, ...this.sky, ...(detailed ? this.detail : {}) },
      side: DoubleSide, transparent: false, blending: NoBlending, stencilWrite: true, ...state,
    });
  }
  groundTerrain(detailed = false): RawShaderMaterial {
    return this.cached(detailed ? "ground-terrain/detailed" : "ground-terrain", () => new RawShaderMaterial({
      vertexShader: groundTerrainVertexShader,
      fragmentShader: detailed ? groundTerrainDetailedFragmentShader : groundTerrainFragmentShader,
      glslVersion: GLSL3, ...(this.cityDefine ? { defines: { [this.cityDefine]: 1 } } : {}),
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

  setAncientMaterial(profile: number): void {
    this.light.ancientMaterial.value = profile;
    if (profile > 0) this.light.ancientTile.value ??= ancientTexture();
  }
  setSceneMode(ancient: boolean): void {
    const define = ancient ? "ANCIENT_ONLY" : "MODERN_ONLY";
    this.cityDefine = define;
    for (const [key, material] of this.fixed) {
      if (!key.startsWith("painting/") && !material.defines?.["AUTHORED_SURFACE"]) material.defines = { ...material.defines, [define]: 1 };
    }
  }
  warmAncient(renderer: WebGLRenderer): void { renderer.initTexture(this.light.ancientTile.value ??= ancientTexture()); }
  model(traffic: boolean, pass: ModelPass, alpha = 1, indoor: IndoorMode = false, skin = false): RawShaderMaterial {
    if (pass === "blend") return this.blend(EqualDepth, traffic, alpha, indoor);
    const mode = indoor === "enclosed" ? "/enclosed" : indoor ? "/indoor" : "";
    return this.cached(traffic + "/" + pass + mode + (skin ? "/skin" : ""), () => {
      const material = this.create(pass === "depth" ? { colorWrite: false } : {});
      if (traffic && pass === "solid" && !skin) material.defines = { ...material.defines, UNSKINNED: 1 };
      this.set(material, { trafficPass: traffic, indoorPass: indoor === "enclosed" ? -1 : indoor ? 1 : 0 });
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

  facade(ghost = false, detailed = false): RawShaderMaterial {
    return this.cached((detailed ? "facade/detailed/" : "facade/") + ghost, () => new RawShaderMaterial({
      vertexShader: facadeVertexShader, fragmentShader: detailed ? facadeDetailedFragmentShader : facadeFragmentShader, glslVersion: GLSL3,
      ...(this.cityDefine ? { defines: { [this.cityDefine]: 1 } } : {}),
      uniforms: {
        daylightGain: this.gain, nightGlow: this.glow, opacity: { value: ghost ? GHOST_FILL : 1 }, lodFade: { value: 1 }, cutHeight: { value: 1e9 },
        facadeMode: this.facadeModeUniform, ...this.open.uniforms, ...this.sky, ...(detailed ? this.detail : {}),
      },
      side: DoubleSide, depthFunc: LessEqualDepth, transparent: false, ...ghost ? GHOST_BLEND : { blending: NoBlending },
    }));
  }

  // A solid model or facade material drawing a share of a crossfading tile's pixels (lodFade, shader-chunks.ts): the
  // same program and uniforms but its own lodFade, one material per step of the dither.
  faded(source: RawShaderMaterial, share: number): RawShaderMaterial {
    if (share >= 1) return source;
    return this.cached(source.uuid + "/" + share, () => {
      const material = source.clone();
      material.uniforms = { ...source.uniforms, lodFade: { value: share } };
      return material;
    });
  }

  ensurePaintings(renderer: WebGLRenderer, spec: PaintingAtlasSpec, needsArt = true): void {
    this.paintingSurfaces.ensure(renderer, spec, needsArt);
  }
  paintingsPending(): boolean { return this.paintingSurfaces.pending(); }
  painting(decal: boolean): RawShaderMaterial {
    return this.cached("painting/" + decal, () => paintingMaterial(decal, { daylightGain: this.gain, nightGlow: this.glow, ...this.sky, ...this.paintingSurfaces.uniforms }));
  }

  dispose(): void {
    for (const material of [...this.fixed.values(), ...this.blends, ...this.surfaceBlends]) material.dispose();
    this.surfaces.dispose(); this.paintingSurfaces.dispose(); this.open.dispose();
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
    this.set(material, { trafficPass: traffic, opacity: alpha, indoorPass: indoor === "enclosed" ? -1 : indoor ? 1 : 0 });
    return material;
  }

  private cached(key: string, make: () => RawShaderMaterial): RawShaderMaterial {
    let material = this.fixed.get(key);
    if (!material) this.fixed.set(key, (material = make()));
    return material;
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
        ...this.sky,
      },
      side: DoubleSide, blending: NoBlending, depthFunc: LessEqualDepth, transparent: false,
    });
    Object.assign(material, state);
    // Plain models and bodies read no weather coverage.
    Object.assign(material.defaultAttributeValues, { particleAlpha: [1] });
    return material;
  }
}
