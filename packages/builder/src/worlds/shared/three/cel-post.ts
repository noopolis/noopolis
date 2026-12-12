// Cel shading over the current look: the scene draws into a full-resolution target with a depth texture, and one
// screen pass lays it on the canvas with ink outlines from depth, light folded into flat bands that keep each
// surface's own colour, a highlight band and rim light on ridges. The pass writes the scene's depth, so names, signs
// and walker dots drawn after it land sharp on top with exact occlusion, as in the pixel look.
// Nothing is allocated until cel shading first draws; with it off the current look draws straight to the canvas.
// The target is not multisampled: resolving four samples of colour and depth cost about 1 ms a frame at DPR 2 on a
// desktop GPU against nothing measurable for the pass itself, and the ink already covers the silhouettes.
import {
  AlwaysDepth, DepthStencilFormat, DepthTexture, NearestFilter, UnsignedByteType, UnsignedInt248Type, Vector2,
  WebGLRenderTarget, type RawShaderMaterial, type Texture, type WebGLRenderer,
} from "three";
import type { AxisView } from "./axis-camera.ts";
import { CEL_GLSL, celInkWeight, celLens, celLensUniforms, setCelLens } from "./cel-glsl.ts";
import { ScreenPass, screenMaterial } from "./post-pass.ts";

/** Ink line width in CSS pixels, the same at every zoom and pixel ratio. */
export const CEL_LINE_CSS = 1.5;

const CEL_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform vec2 uTexel;
uniform float uLine;
uniform float uInk;
uniform float uNightGlow;
${CEL_GLSL}
in vec2 vUv;
out vec4 fragColor;
void main() {
  vec4 src = texture(tColor, vUv);
  float d = texture(tDepth, vUv).r;
  gl_FragDepth = d;
  vec3 col = src.rgb;
  if (src.a > 0.01 && d < 0.9999) {
    float v = max(col.r, max(col.g, col.b));
    // Lit windows and lamps keep their glow by night: no bands and no ink over them.
    float emissive = smoothstep(0.62, 0.92, v) * uNightGlow;
    float lift = mix(1.0, 2.0, uNightGlow);
    vec3 tone = celTone(col, celBand(v, lift, 0.25));
    float hi = smoothstep(0.9, 0.95, v * lift);
    tone = mix(tone, vec3(max(tone.r, max(tone.g, tone.b))), 0.3 * hi);
    col = mix(tone, col, emissive);
    vec3 wide = celInk(tDepth, vUv, uTexel, d, uLine);
    vec3 thin = celInk(tDepth, vUv, uTexel, d, 0.5 * uLine);
    // Two radii give the outline a soft outer half; creases use the thin radius so they read as wide as outlines.
    float ink = max(0.5 * (wide.x + thin.x), 0.45 * thin.z) * uInk * (1.0 - 0.85 * emissive);
    col = mix(col, col * 0.16, ink);
    col += (col * 0.32 + 0.02) * thin.y * uInk * (1.0 - ink) * (1.0 - 0.6 * uNightGlow);
  }
  fragColor = vec4(clamp(col, 0.0, 1.0), src.a);
}`;

export class CelPostPass {
  private readonly renderer: WebGLRenderer;
  private readonly screen: ScreenPass;
  private readonly material: RawShaderMaterial;
  private readonly size = new Vector2();
  private target: WebGLRenderTarget | null = null;
  private depth: DepthTexture | null = null;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.screen = new ScreenPass(renderer);
    this.material = screenMaterial(CEL_FRAGMENT_SHADER, {
      tColor: { value: null as Texture | null },
      tDepth: { value: null as Texture | null },
      uTexel: { value: [1, 1] },
      uLine: { value: CEL_LINE_CSS },
      uInk: { value: 1 },
      uNightGlow: { value: 0 },
      ...celLensUniforms(),
    }, { depthTest: true, depthWrite: true, depthFunc: AlwaysDepth });
  }

  materials(): readonly RawShaderMaterial[] {
    return [this.material];
  }

  /** Binds and clears the drawing-buffer-sized scene target, sizing it first when the canvas changed. */
  begin(): void {
    const { x, y } = this.renderer.getDrawingBufferSize(this.size);
    if (!this.target || this.target.width !== x || this.target.height !== y) this.resize(x, y);
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear(true, true, true);
  }

  /** Lays the cel-shaded scene on the canvas, `ratio` drawing-buffer pixels per CSS pixel. */
  finish(view: AxisView, ratio: number, reach: number, nightGlow: number): void {
    if (!this.target || !this.depth) return;
    const u = this.material.uniforms;
    u["tColor"]!.value = this.target.texture;
    u["tDepth"]!.value = this.depth;
    u["uTexel"]!.value = [1 / this.target.width, 1 / this.target.height];
    u["uLine"]!.value = CEL_LINE_CSS * ratio;
    u["uInk"]!.value = celInkWeight(view.scale);
    u["uNightGlow"]!.value = nightGlow;
    setCelLens(u, celLens(view, reach, 1 / ratio));
    this.screen.draw(this.material, null, true);
  }

  dispose(): void {
    this.release();
    this.screen.dispose();
    this.material.dispose();
  }

  private resize(width: number, height: number): void {
    this.release();
    const depth = new DepthTexture(width, height, UnsignedInt248Type);
    depth.format = DepthStencilFormat;
    depth.minFilter = depth.magFilter = NearestFilter;
    this.depth = depth;
    this.target = new WebGLRenderTarget(width, height, {
      type: UnsignedByteType, depthBuffer: true, stencilBuffer: true, depthTexture: depth,
      minFilter: NearestFilter, magFilter: NearestFilter,
    });
  }

  /** Frees the scene target; the next begin() makes it again. */
  release(): void {
    this.depth?.dispose();
    this.target?.dispose();
    this.depth = null;
    this.target = null;
  }
}
