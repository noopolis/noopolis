// The materials of the building renderer. They share one program (the city shader: vertex colours,
// daylight, lamps, instanced bodies and weather) and differ in uniforms and GPU state; backdrop facades
// use a variant that draws windows (facade-shader.ts). Draw order is
// the frame's order, so every material is opaque to three.js and blends through CustomBlending.
import {
  CustomBlending, DoubleSide, EqualDepth, FrontSide, GLSL3, LessEqualDepth, NoBlending, OneFactor, OneMinusSrcAlphaFactor,
  RawShaderMaterial, SrcAlphaFactor,
} from "three";
import { facadeFragmentShader, facadeVertexShader } from "./facade-shader.ts";
import { sceneFragmentShader, sceneInkShader, skyVertexChunk, trafficAttributes } from "./shader-chunks.ts";
import type { SceneLighting } from "./scene-frame.ts";

const vertexShader = `attribute vec3 position;
attribute vec3 color;
attribute float particleAlpha;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
varying float coverage;
${trafficAttributes}
${sceneInkShader}
${skyVertexChunk(false)}
void main(){
  vec3 world=trafficPass?worldPoint(position):position;
  skyVertex(world);
  coverage=particleAlpha;
  gl_Position=projectionMatrix*modelMatrix*vec4(world,1.0);
  sceneInk(color);
}`;

// How strongly a ghost's faces and its contour show, and how they blend: over what is drawn, writing no depth.
const GHOST_FILL = 0.12, GHOST_LINES = 0.55;
const GHOST_BLEND = {
  blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor,
  blendDstAlpha: OneMinusSrcAlphaFactor, depthWrite: false,
} as const;

// A model at full opacity, its depth alone, or its colour blended over the depth it laid down.
export type ModelPass = "solid" | "depth" | "blend";
interface Uniform<T> { value: T }
// The sky's uniforms (sky-draws.ts), shared by every material that draws a lit surface.
export type SkyUniforms = Readonly<Record<string, Uniform<unknown>>>;

export class SceneMaterials {
  private readonly gain: Uniform<number[]> = { value: [1, 1, 1] };
  private readonly glow: Uniform<number> = { value: 0 };
  private readonly fixed = new Map<string, RawShaderMaterial>();
  private readonly blends: RawShaderMaterial[] = [];
  private usedBlends = 0;
  private readonly sky: SkyUniforms;

  constructor(sky: SkyUniforms = {}) {
    this.sky = sky;
  }

  // Starts a frame: pooled blend materials are handed out again from the first.
  begin(lighting: SceneLighting): void {
    this.gain.value = [...lighting.gain];
    this.glow.value = lighting.glow;
    this.usedBlends = 0;
  }

  // Models (traffic false) or instanced bodies (traffic true) in one pass; alpha is the blend opacity.
  model(traffic: boolean, pass: ModelPass, alpha = 1): RawShaderMaterial {
    if (pass === "blend") return this.blend(EqualDepth, traffic, alpha);
    return this.cached(traffic + "/" + pass, () => {
      const material = this.create(pass === "depth" ? { colorWrite: false } : {});
      this.set(material, { trafficPass: traffic });
      return material;
    });
  }

  // The buildings in front of an opened one: faint volumes over everything drawn, writing no depth so each face
  // shows, and (`lines`) their contours a little stronger.
  ghost(lines = false): RawShaderMaterial {
    return this.cached("ghost/" + lines, () => {
      const material = this.create({ ...GHOST_BLEND });
      this.set(material, { opacity: lines ? GHOST_LINES : GHOST_FILL });
      return material;
    });
  }

  // A district wash: blended at alpha over what is drawn, writing depth like the line drawn after it.
  wash(alpha: number): RawShaderMaterial {
    return this.blend(LessEqualDepth, false, alpha);
  }

  // Weather: pass 1 draws solid particles (closed shells cull their back faces), pass 2 blends the rest
  // without writing depth. Weather carries its final colour, so its daylight gain stays neutral.
  weather(pass: 1 | 2, closed = false): RawShaderMaterial {
    return this.cached("weather/" + pass + "/" + closed, () => {
      const material = this.create(pass === 1 ? { side: closed ? FrontSide : DoubleSide } : {
        blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
        blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor, depthWrite: false,
      });
      material.uniforms.daylightGain = { value: [1, 1, 1] };
      this.set(material, { atmospherePass: pass });
      return material;
    });
  }

  // Backdrop walls with their windows drawn by the shader, under the same daylight and night glow: solid, or faint
  // as a ghost.
  facade(ghost = false): RawShaderMaterial {
    return this.cached("facade/" + ghost, () => new RawShaderMaterial({
      vertexShader: facadeVertexShader, fragmentShader: facadeFragmentShader, glslVersion: GLSL3,
      uniforms: { daylightGain: this.gain, nightGlow: this.glow, opacity: { value: ghost ? GHOST_FILL : 1 }, ...this.sky },
      side: DoubleSide, depthFunc: LessEqualDepth, transparent: false, ...ghost ? GHOST_BLEND : { blending: NoBlending },
    }));
  }

  dispose(): void {
    for (const material of [...this.fixed.values(), ...this.blends]) material.dispose();
    this.fixed.clear();
    this.blends.length = 0;
  }

  // A pooled blend material, handed out once per frame so each draw keeps its own opacity.
  private blend(depthFunc: typeof EqualDepth | typeof LessEqualDepth, traffic: boolean, alpha: number): RawShaderMaterial {
    const material = (this.blends[this.usedBlends++] ??= this.create({
      blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
    }));
    material.depthFunc = depthFunc;
    this.set(material, { trafficPass: traffic, opacity: alpha });
    return material;
  }

  private cached(key: string, make: () => RawShaderMaterial): RawShaderMaterial {
    let material = this.fixed.get(key);
    if (!material) this.fixed.set(key, (material = make()));
    return material;
  }

  private set(material: RawShaderMaterial, values: Readonly<Record<string, number | boolean>>): void {
    for (const [name, value] of Object.entries(values)) {
      const uniform = material.uniforms[name];
      if (uniform) uniform.value = value;
    }
  }

  private create(state: Partial<Pick<RawShaderMaterial, "depthFunc" | "blending" | "blendSrc" | "blendDst" | "blendSrcAlpha" |
    "blendDstAlpha" | "colorWrite" | "depthWrite" | "side">>): RawShaderMaterial {
    const material = new RawShaderMaterial({
      vertexShader, fragmentShader: sceneFragmentShader,
      uniforms: {
        daylightGain: this.gain, nightGlow: this.glow,
        opacity: { value: 1 }, trafficPass: { value: false }, atmospherePass: { value: 0 }, ...this.sky,
      },
      side: DoubleSide, blending: NoBlending, depthFunc: LessEqualDepth, transparent: false,
    });
    Object.assign(material, state);
    // Plain models and bodies read no weather coverage.
    Object.assign(material.defaultAttributeValues, { particleAlpha: [1] });
    return material;
  }
}
