// Low-resolution pixel-art pipeline for the pixel look:
//   1. Chooses a zoom-adaptive integer logical pixel size (2 CSS px at wide/mid zoom for legibility, 3 CSS px
//      closer in for bold isometric diorama sprites) and snaps the orthographic AxisView origin to whole texels
//      into a padded low-res RT, eliminating sub-pixel polygon crawl as the camera pans.
//   2. Runs depth-based outer silhouette ink, convex ridge highlights, concave crease shading, and zoom/time-aware
//      hue-shifted tonal ramp quantization with restrained world-locked 4x4 Bayer dithering at low resolution.
//   3. Blits the quantized low-res target to the canvas with exact nearest sampling and writes gl_FragDepth so
//      full-resolution 3D signs/titles and distant walker dots composite sharply on top with exact depth occlusion.
import {
  AlwaysDepth, BufferGeometry, DepthStencilFormat, DepthTexture, Float32BufferAttribute, GLSL3,
  Mesh, NearestFilter, NoBlending, OrthographicCamera, RawShaderMaterial, Scene, UnsignedByteType,
  UnsignedInt248Type, WebGLRenderTarget,
  type Texture, type WebGLRenderer,
} from "three";
import type { AxisView } from "./axis-camera.ts";

export const PIXEL_SIZE = 3;
export const PIXEL_SIZE_MID = 2;

/** Picks an integer CSS pixel size per logical art pixel so landmarks and crowds stay legible at every zoom. */
export function pixelSizeForScale(scale: number): number {
  return scale < 13 ? PIXEL_SIZE_MID : PIXEL_SIZE;
}

export interface SnappedPixelView {
  readonly view: AxisView;
  readonly pixelSize: number;
  readonly lowW: number;
  readonly lowH: number;
  readonly errX: number;
  readonly errY: number;
  readonly ditherOriginX: number;
  readonly ditherOriginY: number;
}

/** Computes a texel-snapped padded AxisView so panning never causes edge or dither crawl. */
export function snapPixelView(view: AxisView, pixelSize = pixelSizeForScale(view.scale)): SnappedPixelView {
  const lowW = Math.max(4, Math.ceil(view.w / pixelSize) + 2);
  const lowH = Math.max(4, Math.ceil(view.h / pixelSize) + 2);
  const snapX = Math.round(view.ox / pixelSize);
  const snapY = Math.round(view.oy / pixelSize);
  const snapOx = snapX * pixelSize;
  const snapOy = snapY * pixelSize;
  return {
    view: {
      ...view,
      ox: snapOx + pixelSize,
      oy: snapOy + pixelSize,
      w: lowW * pixelSize,
      h: lowH * pixelSize,
    },
    pixelSize,
    lowW,
    lowH,
    errX: view.ox - snapOx,
    errY: view.oy - snapOy,
    ditherOriginX: ((snapX % 4) + 4) % 4,
    ditherOriginY: ((snapY % 4) + 4) % 4,
  };
}

const FS_VS = `precision highp float;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// Runs at low resolution (lowW x lowH): depth silhouette + ridge highlights + zoom/time-aware hue-shifted
// pixel-art ramp quantization with restrained world-locked Bayer 4x4 dithering.
const PIXEL_QUANTIZE_FS = `precision highp float;
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform vec2 uLowSize;
uniform vec2 uDitherOrigin;
uniform float uEdgeWeight;
uniform float uReach;
uniform float uNightGlow;
uniform float uToneSteps;
uniform float uHueSteps;
in vec2 vUv;
out vec4 fragColor;

float bayer4(ivec2 p) {
  int x = ((p.x % 4) + 4) % 4;
  int y = ((p.y % 4) + 4) % 4;
  int i = y * 4 + x;
  if (i == 0) return 0.0 / 16.0;
  if (i == 1) return 8.0 / 16.0;
  if (i == 2) return 2.0 / 16.0;
  if (i == 3) return 10.0 / 16.0;
  if (i == 4) return 12.0 / 16.0;
  if (i == 5) return 4.0 / 16.0;
  if (i == 6) return 14.0 / 16.0;
  if (i == 7) return 6.0 / 16.0;
  if (i == 8) return 3.0 / 16.0;
  if (i == 9) return 11.0 / 16.0;
  if (i == 10) return 1.0 / 16.0;
  if (i == 11) return 9.0 / 16.0;
  if (i == 12) return 15.0 / 16.0;
  if (i == 13) return 7.0 / 16.0;
  if (i == 14) return 13.0 / 16.0;
  return 5.0 / 16.0;
}

vec3 rgbToHsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-5;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsvToRgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

void main() {
  vec4 sampleCol = texture(tColor, vUv);
  if (sampleCol.a < 0.01) { fragColor = vec4(0.0); return; }
  vec3 col = clamp(sampleCol.rgb, 0.0, 1.0);
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float d = texture(tDepth, vUv).r;

  // Depth-derived architectural linework: dark outer silhouettes, bright sunlit roof/cornice ridges,
  // and subtle concave corner occlusion. Masked off bright night windows and lamps so lights stay crisp.
  if (uEdgeWeight > 0.01 && d < 0.9999) {
    vec2 tx = 1.0 / uLowSize;
    float dL = texture(tDepth, vUv - vec2(tx.x, 0.0)).r;
    float dR = texture(tDepth, vUv + vec2(tx.x, 0.0)).r;
    float dU = texture(tDepth, vUv + vec2(0.0, tx.y)).r;
    float dD = texture(tDepth, vUv - vec2(0.0, tx.y)).r;
    float zScale = max(2.0 * uReach, 1.0);
    float farUnits = (max(max(dL, dR), max(dU, dD)) - d) * zScale;
    float silEdge = smoothstep(0.42, 1.20, farUnits) * uEdgeWeight;

    float maxDiff = max(max(abs(dL - d), abs(dR - d)), max(abs(dU - d), abs(dD - d))) * zScale;
    float isInner = 1.0 - smoothstep(0.55, 1.25, maxDiff);
    float curvH = (0.5 * (dL + dR) - d) * zScale;
    float curvV = (0.5 * (dU + dD) - d) * zScale;
    float convex = smoothstep(0.045, 0.18, max(curvH, curvV)) * isInner * uEdgeWeight;
    float concave = smoothstep(0.045, 0.18, max(-curvH, -curvV)) * isInner * uEdgeWeight;

    float emissive = smoothstep(0.62, 0.92, lum) * uNightGlow;
    float darkFactor = (0.34 * silEdge + 0.14 * concave) * (1.0 - 0.85 * emissive);
    col *= 1.0 - darkFactor;
    // Tint convex ridge lift by the surface's own colour so roofs and cornices pop without pale sparkles on foliage.
    vec3 rimTint = col * 0.26 + vec3(0.025, 0.024, 0.020);
    col += rimTint * convex * (1.0 - 0.65 * uNightGlow);
    col = clamp(col, 0.0, 1.0);
  }

  // Slight pixel-art crispness and colour punch before ramp quantization.
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = clamp(mix(vec3(luma), col, mix(1.16, 1.10, uNightGlow)), 0.0, 1.0);
  vec3 hsv = rgbToHsv(col);

  // World-locked 4x4 Bayer phase for clean, restrained gradient transitions without roof static.
  ivec2 texelTopDown = ivec2(int(floor(gl_FragCoord.x)), int(uLowSize.y) - 1 - int(floor(gl_FragCoord.y)));
  float b = bayer4(texelTopDown - ivec2(uDitherOrigin)) - 0.5;

  // Perceptual gamma-spaced value quantization keeps deep night shadows rich instead of milky grey.
  float gammaV = mix(0.88, 0.78, uNightGlow);
  float vCurve = pow(max(hsv.z, 0.0), gammaV);
  float vDith = clamp(vCurve + b * (0.10 / uToneSteps), 0.0, 1.0);
  float vQ = pow(floor(vDith * uToneSteps + 0.5) / uToneSteps, 1.0 / gammaV);
  // Keep very dark night shadows deep navy rather than snapping to flat black.
  vQ = max(vQ, mix(0.03, 0.024, uNightGlow));

  // Saturation snaps into crisp pixel-art chroma tiers with a soft low-chroma stone tier so travertine,
  // marble, and limestone stay warm neutral instead of jumping to saturated cream.
  float sQ = 0.0;
  float hQ = hsv.x;
  if (hsv.y > 0.045) {
    float sDith = clamp(hsv.y + b * 0.018, 0.0, 1.0);
    sQ = hsv.y < 0.13 ? 0.08 : clamp(floor(sDith * 5.0 + 0.5) / 5.0, 0.16, 0.96);
    hQ = fract(floor(hsv.x * uHueSteps + 0.5) / uHueSteps);
  }

  vec3 qRgb = hsvToRgb(vec3(hQ, sQ, vQ));

  // Classic pixel-art hue shift: warm sunlit highlights and cool slate/indigo shadows.
  float hiMask = smoothstep(0.58, 0.92, vQ) * (1.0 - 0.5 * uNightGlow);
  float loMask = 1.0 - smoothstep(0.08, 0.42, vQ);
  vec3 warmShift = vec3(1.035, 1.008, 0.945);
  vec3 coolShift = mix(vec3(0.90, 0.95, 1.08), vec3(0.78, 0.87, 1.16), uNightGlow);
  qRgb *= mix(vec3(1.0), warmShift, hiMask);
  qRgb *= mix(vec3(1.0), coolShift, loMask * 0.75);

  fragColor = vec4(clamp(qRgb, 0.0, 1.0), sampleCol.a);
}`;

// Lightweight full-resolution nearest blit with sub-texel pan compensation and depth write for sharp overlays.
const PIXEL_BLIT_FS = `precision highp float;
uniform sampler2D tQuant;
uniform highp sampler2D tDepth;
uniform vec2 uCssSize;
uniform vec2 uLowSize;
uniform vec2 uSnapErr;
uniform float uPixelSize;
in vec2 vUv;
out vec4 fragColor;
void main() {
  float cssX = vUv.x * uCssSize.x;
  float cssY = (1.0 - vUv.y) * uCssSize.y;
  vec2 texel = floor(vec2(cssX - uSnapErr.x + uPixelSize, cssY - uSnapErr.y + uPixelSize) / uPixelSize);
  vec2 lowUv = vec2((texel.x + 0.5) / uLowSize.x, 1.0 - (texel.y + 0.5) / uLowSize.y);
  vec4 c = texture(tQuant, lowUv);
  gl_FragDepth = c.a < 0.01 ? 1.0 : texture(tDepth, lowUv).r;
  fragColor = c;
}`;

function makeFullscreenGeometry(): BufferGeometry {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  return geo;
}

export class PixelPostPass {
  private readonly renderer: WebGLRenderer;
  private readonly fsScene = new Scene();
  private readonly fsCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly fsGeo = makeFullscreenGeometry();
  private readonly quantMat: RawShaderMaterial;
  private readonly blitMat: RawShaderMaterial;
  private readonly fsMesh: Mesh;

  private lowRT: WebGLRenderTarget | null = null;
  private quantRT: WebGLRenderTarget | null = null;
  private depthTex: DepthTexture | null = null;
  private lowW = 0;
  private lowH = 0;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.quantMat = new RawShaderMaterial({
      vertexShader: FS_VS,
      fragmentShader: PIXEL_QUANTIZE_FS,
      glslVersion: GLSL3,
      uniforms: {
        tColor: { value: null as Texture | null },
        tDepth: { value: null as Texture | null },
        uLowSize: { value: [1, 1] },
        uDitherOrigin: { value: [0, 0] },
        uEdgeWeight: { value: 0 },
        uReach: { value: 100 },
        uNightGlow: { value: 0 },
        uToneSteps: { value: 10 },
        uHueSteps: { value: 20 },
      },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
      transparent: false,
    });
    this.blitMat = new RawShaderMaterial({
      vertexShader: FS_VS,
      fragmentShader: PIXEL_BLIT_FS,
      glslVersion: GLSL3,
      uniforms: {
        tQuant: { value: null as Texture | null },
        tDepth: { value: null as Texture | null },
        uCssSize: { value: [1, 1] },
        uLowSize: { value: [1, 1] },
        uSnapErr: { value: [0, 0] },
        uPixelSize: { value: PIXEL_SIZE_MID },
      },
      depthTest: true,
      depthWrite: true,
      depthFunc: AlwaysDepth,
      blending: NoBlending,
      transparent: false,
    });
    this.fsMesh = new Mesh(this.fsGeo, this.blitMat);
    this.fsMesh.frustumCulled = false;
    this.fsScene.add(this.fsMesh);
  }

  /** Materials used by the pixel passes, for async shader compilation during mount. */
  materials(): readonly RawShaderMaterial[] {
    return [this.quantMat, this.blitMat];
  }

  /** Resizes the low-res target if needed, binds it, clears colour/depth/stencil, and returns the snapped view. */
  begin(view: AxisView): SnappedPixelView {
    const snapped = snapPixelView(view, pixelSizeForScale(view.scale));
    if (snapped.lowW !== this.lowW || snapped.lowH !== this.lowH || !this.lowRT) {
      this.resize(snapped.lowW, snapped.lowH);
    }
    this.renderer.setRenderTarget(this.lowRT);
    this.renderer.clear(true, true, true);
    return snapped;
  }

  /** Quantizes at low resolution, then nearest-blits to the canvas with depth write for crisp overlays. */
  finish(view: AxisView, snapped: SnappedPixelView, reach: number, nightGlow: number): void {
    if (!this.lowRT || !this.quantRT || !this.depthTex) return;
    const zoomMix = smoothstep(5.0, 15.0, view.scale);
    const qu = this.quantMat.uniforms;
    qu["tColor"]!.value = this.lowRT.texture;
    qu["tDepth"]!.value = this.depthTex;
    qu["uLowSize"]!.value = [snapped.lowW, snapped.lowH];
    qu["uDitherOrigin"]!.value = [snapped.ditherOriginX, snapped.ditherOriginY];
    qu["uEdgeWeight"]!.value = 0.32 + 0.68 * smoothstep(2.5, 11.0, view.scale);
    qu["uReach"]!.value = Math.max(reach, 1);
    qu["uNightGlow"]!.value = nightGlow;
    qu["uToneSteps"]!.value = 12 - 3 * zoomMix;
    qu["uHueSteps"]!.value = 24 - 6 * zoomMix;
    this.fsMesh.material = this.quantMat;
    this.renderer.setRenderTarget(this.quantRT);
    this.renderer.render(this.fsScene, this.fsCam);

    const bu = this.blitMat.uniforms;
    bu["tQuant"]!.value = this.quantRT.texture;
    bu["tDepth"]!.value = this.depthTex;
    bu["uCssSize"]!.value = [view.w, view.h];
    bu["uLowSize"]!.value = [snapped.lowW, snapped.lowH];
    bu["uSnapErr"]!.value = [snapped.errX, snapped.errY];
    bu["uPixelSize"]!.value = snapped.pixelSize;
    this.fsMesh.material = this.blitMat;
    this.renderer.setRenderTarget(null);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  dispose(): void {
    this.releaseTarget();
    this.fsScene.clear();
    this.fsGeo.dispose();
    this.quantMat.dispose();
    this.blitMat.dispose();
  }

  private resize(w: number, h: number): void {
    this.releaseTarget();
    this.lowW = w;
    this.lowH = h;
    const depth = new DepthTexture(w, h, UnsignedInt248Type);
    depth.format = DepthStencilFormat;
    depth.minFilter = NearestFilter;
    depth.magFilter = NearestFilter;
    this.depthTex = depth;
    this.lowRT = new WebGLRenderTarget(w, h, {
      type: UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: true,
      depthTexture: depth,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    this.quantRT = new WebGLRenderTarget(w, h, {
      type: UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
  }

  private releaseTarget(): void {
    this.depthTex?.dispose();
    this.lowRT?.dispose();
    this.quantRT?.dispose();
    this.depthTex = null;
    this.lowRT = null;
    this.quantRT = null;
    this.lowW = 0;
    this.lowH = 0;
  }
}

function smoothstep(lo: number, hi: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
