// Low-resolution pixel-art pipeline for the pixel look:
//   1. Snaps the orthographic AxisView origin to whole logical texels (PIXEL_SIZE CSS px) into a padded low-res RT,
//      eliminating sub-pixel polygon crawl as the camera pans.
//   2. Runs depth-edge silhouette accent, world-locked 4x4 Bayer ordered dithering, and perceptual 36-colour palette
//      matching at low resolution (1/9 to 1/36 the pixel count of the canvas).
//   3. Blits the quantized low-res target to the canvas with exact nearest sampling and writes gl_FragDepth so
//      full-resolution 3D signs/titles and walker dots composite sharply on top with exact depth occlusion.
import {
  AlwaysDepth, BufferGeometry, DepthStencilFormat, DepthTexture, Float32BufferAttribute, GLSL3,
  Mesh, NearestFilter, NoBlending, OrthographicCamera, RawShaderMaterial, Scene, UnsignedByteType,
  UnsignedInt248Type, WebGLRenderTarget,
  type Texture, type WebGLRenderer,
} from "three";
import type { AxisView } from "./axis-camera.ts";

export const PIXEL_SIZE = 3;

export interface SnappedPixelView {
  readonly view: AxisView;
  readonly lowW: number;
  readonly lowH: number;
  readonly errX: number;
  readonly errY: number;
  readonly ditherOriginX: number;
  readonly ditherOriginY: number;
}

/** Computes a texel-snapped padded AxisView so panning never causes edge or dither crawl. */
export function snapPixelView(view: AxisView, pixelSize = PIXEL_SIZE): SnappedPixelView {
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

// 36-colour curated palette balancing muted architectural stonework, warm brick/terracotta, slate/water blues,
// sage/olive foliage, neutral asphalt/concrete, deep twilight shadows and warm night-window/lamp golds.
const PIXEL_PALETTE_GLSL = `
const int PALETTE_SIZE = 36;
const vec3 PALETTE[PALETTE_SIZE] = vec3[PALETTE_SIZE](
  vec3(0.082, 0.106, 0.165), vec3(0.114, 0.133, 0.176), vec3(0.153, 0.196, 0.275), vec3(0.200, 0.247, 0.314),
  vec3(0.259, 0.337, 0.412), vec3(0.361, 0.467, 0.522), vec3(0.490, 0.612, 0.651), vec3(0.647, 0.745, 0.761),
  vec3(0.788, 0.859, 0.863), vec3(0.231, 0.412, 0.596), vec3(0.384, 0.580, 0.741),
  vec3(0.220, 0.239, 0.259), vec3(0.345, 0.376, 0.400), vec3(0.498, 0.529, 0.549), vec3(0.663, 0.690, 0.702),
  vec3(0.812, 0.827, 0.824),
  vec3(0.290, 0.247, 0.220), vec3(0.431, 0.361, 0.306), vec3(0.580, 0.490, 0.404), vec3(0.741, 0.643, 0.533),
  vec3(0.859, 0.776, 0.651), vec3(0.937, 0.894, 0.800),
  vec3(0.322, 0.153, 0.141), vec3(0.490, 0.227, 0.184), vec3(0.659, 0.325, 0.231), vec3(0.800, 0.451, 0.302),
  vec3(0.890, 0.616, 0.392), vec3(0.851, 0.282, 0.329),
  vec3(0.949, 0.773, 0.420), vec3(0.980, 0.890, 0.620), vec3(1.000, 0.957, 0.820),
  vec3(0.145, 0.220, 0.161), vec3(0.235, 0.349, 0.220), vec3(0.353, 0.478, 0.278), vec3(0.502, 0.620, 0.345),
  vec3(0.663, 0.741, 0.459)
);`;

// Runs at low resolution (lowW x lowH): depth-edge silhouette + world-locked Bayer4 dithering + palette lookup.
const PIXEL_QUANTIZE_FS = `precision highp float;
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform vec2 uLowSize;
uniform vec2 uDitherOrigin;
uniform float uEdgeWeight;
uniform float uDepthStep;
in vec2 vUv;
out vec4 fragColor;

${PIXEL_PALETTE_GLSL}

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

vec3 nearestPalette(vec3 c) {
  vec3 best = PALETTE[0];
  float bestD = 1e9;
  for (int i = 0; i < PALETTE_SIZE; i++) {
    vec3 p = PALETTE[i];
    vec3 d = c - p;
    float rm = 0.5 * (c.r + p.r);
    float dist = (2.0 + rm) * d.r * d.r + 4.0 * d.g * d.g + (3.0 - rm) * d.b * d.b;
    if (dist < bestD) { bestD = dist; best = p; }
  }
  return best;
}

void main() {
  vec4 sampleCol = texture(tColor, vUv);
  if (sampleCol.a < 0.01) { fragColor = vec4(0.0); return; }
  vec3 col = sampleCol.rgb;
  float d = texture(tDepth, vUv).r;
  if (uEdgeWeight > 0.01 && d < 0.9999) {
    vec2 tx = 1.0 / uLowSize;
    float dL = texture(tDepth, vUv - vec2(tx.x, 0.0)).r;
    float dR = texture(tDepth, vUv + vec2(tx.x, 0.0)).r;
    float dU = texture(tDepth, vUv + vec2(0.0, tx.y)).r;
    float dD = texture(tDepth, vUv - vec2(0.0, tx.y)).r;
    float farDelta = max(max(dL, dR), max(dU, dD)) - d;
    float edge = smoothstep(uDepthStep, uDepthStep * 2.5, farDelta);
    col *= 1.0 - 0.24 * edge * uEdgeWeight;
  }
  // Convert bottom-up fragCoord to top-down logical texel coordinate so Bayer phase locks to world origin.
  ivec2 texelTopDown = ivec2(int(floor(gl_FragCoord.x)), int(uLowSize.y) - 1 - int(floor(gl_FragCoord.y)));
  float b = bayer4(texelTopDown - ivec2(uDitherOrigin)) - 0.5;
  vec3 dithered = clamp(col + vec3(b * 0.072), 0.0, 1.0);
  fragColor = vec4(nearestPalette(dithered), sampleCol.a);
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
        uDepthStep: { value: 0.01 },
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
        uPixelSize: { value: PIXEL_SIZE },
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

  /** Resizes the low-res target if needed, binds it, clears colour/depth/stencil, and returns the snapped view. */
  begin(view: AxisView): SnappedPixelView {
    const snapped = snapPixelView(view, PIXEL_SIZE);
    if (snapped.lowW !== this.lowW || snapped.lowH !== this.lowH || !this.lowRT) {
      this.resize(snapped.lowW, snapped.lowH);
    }
    this.renderer.setRenderTarget(this.lowRT);
    this.renderer.clear(true, true, true);
    return snapped;
  }

  /** Quantizes at low resolution, then nearest-blits to the canvas with depth write for crisp overlays. */
  finish(view: AxisView, snapped: SnappedPixelView, reach: number): void {
    if (!this.lowRT || !this.quantRT || !this.depthTex) return;
    const qu = this.quantMat.uniforms;
    qu["tColor"]!.value = this.lowRT.texture;
    qu["tDepth"]!.value = this.depthTex;
    qu["uLowSize"]!.value = [snapped.lowW, snapped.lowH];
    qu["uDitherOrigin"]!.value = [snapped.ditherOriginX, snapped.ditherOriginY];
    qu["uEdgeWeight"]!.value = smoothstep(4.5, 13.0, view.scale);
    qu["uDepthStep"]!.value = 2.4 / Math.max(2 * reach, 1);
    this.fsMesh.material = this.quantMat;
    this.renderer.setRenderTarget(this.quantRT);
    this.renderer.render(this.fsScene, this.fsCam);

    const bu = this.blitMat.uniforms;
    bu["tQuant"]!.value = this.quantRT.texture;
    bu["tDepth"]!.value = this.depthTex;
    bu["uCssSize"]!.value = [view.w, view.h];
    bu["uLowSize"]!.value = [snapped.lowW, snapped.lowH];
    bu["uSnapErr"]!.value = [snapped.errX, snapped.errY];
    bu["uPixelSize"]!.value = PIXEL_SIZE;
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
