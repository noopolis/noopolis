// The soft glow round lit windows and street lamps after dusk, for the current look (the detailed look blooms in its own
// pipeline). The canvas is copied once, its bright pixels kept at a quarter of its size, blurred down an eighth and back,
// and laid over the canvas additively. Nothing is allocated or drawn while the night glow is off, so a day frame costs
// what it did before.
import {
  BufferGeometry, CustomBlending, Float32BufferAttribute, FramebufferTexture, GLSL3, LinearFilter, Mesh, NoBlending, OneFactor,
  OrthographicCamera, RawShaderMaterial, RGBAFormat, Scene, UnsignedByteType, Vector2, WebGLRenderTarget, ZeroFactor,
  type Texture, type WebGLRenderer,
} from "three";
import { DOWN_FRAGMENT_SHADER, POST_VERTEX_SHADER, UP_FRAGMENT_SHADER } from "./detailed-post-shaders.ts";

/** Below this night glow the pass does not run. */
export const GLOW_FROM = 0.02;

// Keeps the warm, bright pixels: lit windows and lamps, not the pale walls and paving a moonlit night leaves grey.
const KEEP_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tSrc;
uniform vec2 uTx;
in vec2 vUv;
out vec4 fragColor;
vec3 keep(vec2 o) {
  vec3 c = texture(tSrc, vUv + o * uTx).rgb;
  float l = max(c.r, max(c.g, c.b));
  float warm = smoothstep(0.02, 0.2, c.r - c.b);
  return c * smoothstep(0.5, 0.9, l) * mix(0.35, 1.0, warm);
}
void main() {
  fragColor = vec4((keep(vec2(-1.0, -1.0)) + keep(vec2(1.0, -1.0)) + keep(vec2(-1.0, 1.0)) + keep(vec2(1.0, 1.0))) * 0.25, 1.0);
}`;

const LAY_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tSrc;
uniform sampler2D tBase;
uniform float uK;
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec3 base = texture(tBase, vUv).rgb;
  vec3 halo = texture(tSrc, vUv).rgb * uK;
  // Spread light onto darker surfaces. A fully lit emitter already shows its authored colour.
  float room = 1.0 - max(base.r, max(base.g, base.b));
  float peak = max(halo.r, max(halo.g, halo.b));
  fragColor = vec4(halo * min(1.0, room / max(peak, 0.0001)), 1.0);
}`;

// Adding adds light only: the colour adds up and the alpha stays the canvas's own, so the sky the page draws behind a
// transparent canvas still shows where no building stands.
const ADD = { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;
const pass = (fragmentShader: string, uniforms: Record<string, { value: unknown }>, add = false): RawShaderMaterial =>
  new RawShaderMaterial({ vertexShader: POST_VERTEX_SHADER, fragmentShader, glslVersion: GLSL3, uniforms, depthTest: false,
    depthWrite: false, transparent: add, ...(add ? ADD : { blending: NoBlending }) });

/** The glow's strength over the canvas for a night glow of `glow` (0 by day, 1 deep in the night). */
export const glowStrength = (glow: number): number => glow < GLOW_FROM ? 0 : 0.9 * Math.min(1, glow);

export class NightGlowPass {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly geometry = new BufferGeometry();
  private readonly mesh: Mesh;
  private readonly keep = pass(KEEP_FRAGMENT_SHADER, { tSrc: { value: null as Texture | null }, uTx: { value: [0, 0] } });
  private readonly down = pass(DOWN_FRAGMENT_SHADER, { tSrc: { value: null as Texture | null }, uTx: { value: [0, 0] } });
  private readonly up = pass(UP_FRAGMENT_SHADER, { tSrc: { value: null as Texture | null }, uTx: { value: [0, 0] }, uK: { value: 1 } }, true);
  private readonly lay = pass(LAY_FRAGMENT_SHADER, { tSrc: { value: null as Texture | null }, tBase: { value: null as Texture | null }, uK: { value: 0 } }, true);
  private copy: FramebufferTexture | null = null;
  private quarter: WebGLRenderTarget | null = null;
  private eighth: WebGLRenderTarget | null = null;
  private readonly origin = new Vector2();
  private readonly renderer: WebGLRenderer;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.geometry.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mesh = new Mesh(this.geometry, this.keep);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** Lays the glow over what the canvas holds now, `width` by `height` drawing-buffer pixels; false when it is day. */
  apply(width: number, height: number, glow: number): boolean {
    const strength = glowStrength(glow);
    if (!strength) return false;
    this.size(Math.max(4, Math.round(width)), Math.max(4, Math.round(height)));
    const copy = this.copy!, quarter = this.quarter!, eighth = this.eighth!;
    this.renderer.setRenderTarget(null);
    this.renderer.copyFramebufferToTexture(copy, this.origin);
    this.draw(this.keep, { tSrc: copy, uTx: [1 / copy.image.width, 1 / copy.image.height] }, quarter);
    this.draw(this.down, { tSrc: quarter.texture, uTx: [1 / quarter.width, 1 / quarter.height] }, eighth);
    this.draw(this.up, { tSrc: eighth.texture, uTx: [1 / eighth.width, 1 / eighth.height], uK: 1 }, quarter);
    this.draw(this.lay, { tSrc: quarter.texture, tBase: copy, uK: strength }, null);
    return true;
  }

  materials(): readonly RawShaderMaterial[] {
    return [this.keep, this.down, this.up, this.lay];
  }

  dispose(): void {
    this.release();
    this.geometry.dispose();
    for (const material of this.materials()) material.dispose();
  }

  private draw(material: RawShaderMaterial, values: Record<string, unknown>, target: WebGLRenderTarget | null): void {
    for (const [name, value] of Object.entries(values)) material.uniforms[name]!.value = value;
    this.mesh.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  private size(width: number, height: number): void {
    if (this.copy?.image.width === width && this.copy.image.height === height) return;
    this.release();
    this.copy = new FramebufferTexture(width, height);
    this.copy.minFilter = this.copy.magFilter = LinearFilter;
    const target = (w: number, h: number): WebGLRenderTarget => new WebGLRenderTarget(Math.max(2, w), Math.max(2, h), {
      type: UnsignedByteType, format: RGBAFormat, depthBuffer: false, stencilBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter,
    });
    this.quarter = target(width >> 2, height >> 2);
    this.eighth = target(width >> 3, height >> 3);
  }

  private release(): void {
    this.copy?.dispose();
    this.quarter?.dispose();
    this.eighth?.dispose();
    this.copy = this.quarter = this.eighth = null;
  }
}
