// Low-resolution pixel-art pipeline for the pixel look:
//   1. Chooses a zoom-adaptive integer logical pixel size (2 CSS px at wide/mid zoom for legibility, 3 CSS px
//      closer in for bold isometric diorama sprites) and snaps the orthographic AxisView origin to whole texels
//      into a padded low-res RT, eliminating sub-pixel polygon crawl as the camera pans.
//   2. Runs depth-based outer silhouette ink, convex ridge highlights, concave crease shading, and zoom/time-aware
//      hue-shifted tonal ramp quantization with restrained world-locked 4x4 Bayer dithering at low resolution.
//   3. Blits the quantized low-res target to the canvas with exact nearest sampling and writes gl_FragDepth so
//      full-resolution 3D signs/titles and distant walker dots composite sharply on top with exact depth occlusion.
// With cel shading on, step 2 runs its cel variant (pixel-post-shaders.ts), compiled on first use.
import {
  AlwaysDepth, DepthStencilFormat, DepthTexture, NearestFilter, UnsignedByteType, UnsignedInt248Type,
  WebGLRenderTarget, type RawShaderMaterial, type Texture, type WebGLRenderer,
} from "three";
import type { AxisView } from "./axis-camera.ts";
import { celLens, celLensUniforms, setCelLens } from "./cel-glsl.ts";
import { PIXEL_BLIT_FS, PIXEL_QUANTIZE_FS } from "./pixel-post-shaders.ts";
import { ScreenPass, screenMaterial } from "./post-pass.ts";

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

const quantMaterial = (cel: boolean): RawShaderMaterial => screenMaterial(PIXEL_QUANTIZE_FS, {
  tColor: { value: null as Texture | null },
  tDepth: { value: null as Texture | null },
  uLowSize: { value: [1, 1] },
  uDitherOrigin: { value: [0, 0] },
  uEdgeWeight: { value: 0 },
  uReach: { value: 100 },
  uNightGlow: { value: 0 },
  uToneSteps: { value: 10 },
  uHueSteps: { value: 20 },
  ...(cel ? celLensUniforms() : {}),
}, cel ? { defines: { CEL: 1 } } : {});

export class PixelPostPass {
  private readonly renderer: WebGLRenderer;
  private readonly screen: ScreenPass;
  private readonly quantMat = quantMaterial(false);
  private celMat: RawShaderMaterial | null = null;
  private readonly blitMat: RawShaderMaterial;

  private lowRT: WebGLRenderTarget | null = null;
  private quantRT: WebGLRenderTarget | null = null;
  private depthTex: DepthTexture | null = null;
  private lowW = 0;
  private lowH = 0;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.screen = new ScreenPass(renderer);
    this.blitMat = screenMaterial(PIXEL_BLIT_FS, {
      tQuant: { value: null as Texture | null },
      tDepth: { value: null as Texture | null },
      uCssSize: { value: [1, 1] },
      uLowSize: { value: [1, 1] },
      uSnapErr: { value: [0, 0] },
      uPixelSize: { value: PIXEL_SIZE_MID },
    }, { depthTest: true, depthWrite: true, depthFunc: AlwaysDepth });
  }

  /** Materials used by the pixel passes (with cel shading's when `cel`), for async shader compilation during mount. */
  materials(cel = false): readonly RawShaderMaterial[] {
    return [cel ? this.celQuant() : this.quantMat, this.blitMat];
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

  /** Quantizes at low resolution (cel shaded when `cel`), then nearest-blits to the canvas with depth write for crisp overlays. */
  finish(view: AxisView, snapped: SnappedPixelView, reach: number, nightGlow: number, cel = false): void {
    if (!this.lowRT || !this.quantRT || !this.depthTex) return;
    const zoomMix = smoothstep(5.0, 15.0, view.scale);
    const quant = cel ? this.celQuant() : this.quantMat;
    const qu = quant.uniforms;
    qu["tColor"]!.value = this.lowRT.texture;
    qu["tDepth"]!.value = this.depthTex;
    qu["uLowSize"]!.value = [snapped.lowW, snapped.lowH];
    qu["uDitherOrigin"]!.value = [snapped.ditherOriginX, snapped.ditherOriginY];
    qu["uEdgeWeight"]!.value = 0.32 + 0.68 * smoothstep(2.5, 11.0, view.scale);
    qu["uReach"]!.value = Math.max(reach, 1);
    qu["uNightGlow"]!.value = nightGlow;
    qu["uToneSteps"]!.value = 12 - 3 * zoomMix;
    qu["uHueSteps"]!.value = 24 - 6 * zoomMix;
    if (cel) setCelLens(qu, celLens(snapped.view, reach, snapped.pixelSize));
    this.screen.draw(quant, this.quantRT);

    const bu = this.blitMat.uniforms;
    bu["tQuant"]!.value = this.quantRT.texture;
    bu["tDepth"]!.value = this.depthTex;
    bu["uCssSize"]!.value = [view.w, view.h];
    bu["uLowSize"]!.value = [snapped.lowW, snapped.lowH];
    bu["uSnapErr"]!.value = [snapped.errX, snapped.errY];
    bu["uPixelSize"]!.value = snapped.pixelSize;
    this.screen.draw(this.blitMat, null, true);
  }

  dispose(): void {
    this.releaseTarget();
    this.screen.dispose();
    this.quantMat.dispose();
    this.celMat?.dispose();
    this.blitMat.dispose();
  }

  private celQuant(): RawShaderMaterial {
    return (this.celMat ??= quantMaterial(true));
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
