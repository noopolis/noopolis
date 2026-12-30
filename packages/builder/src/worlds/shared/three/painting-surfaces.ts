// Manages lazy GPU textures for the shared ancient paintings pass (KTX2 2D texture array + inscription atlas).
// Allocates nothing for cities without paintings and disposes every texture cleanly on renderer disposal.
import {
  CustomBlending, DataArrayTexture, DataTexture, DoubleSide, GLSL3, LessEqualDepth, NoBlending,
  OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, RGBAFormat, SrcAlphaFactor, UnsignedByteType,
  type Texture, type WebGLRenderer,
} from "three";
import { clearRetryPause, nextRetryAt, nowMs } from "../../core/index.ts";
import { buildInscriptionAtlas, type PaintingAtlasSpec } from "./ancient-inscriptions-atlas.ts";
import { paintingFragmentShader, paintingVertexShader } from "./painting-shader.ts";

export type { PaintingAtlasSpec };

const paintingAtlasListeners = new Set<() => void>();
export function onPaintingAtlasLoaded(listener: () => void): () => void {
  paintingAtlasListeners.add(listener);
  return () => { paintingAtlasListeners.delete(listener); };
}

/** Builds an opaque (fresco/mosaic) or alpha-blended (notice/graffito) GLSL3 painting material. */
export function paintingMaterial(
  decal: boolean,
  uniforms: Readonly<Record<string, { value: unknown }>>,
): RawShaderMaterial {
  return new RawShaderMaterial({
    vertexShader: paintingVertexShader,
    fragmentShader: paintingFragmentShader,
    glslVersion: GLSL3,
    uniforms: { ...uniforms, opacity: { value: 1 }, lodFade: { value: 1 } },
    side: DoubleSide,
    depthFunc: LessEqualDepth,
    transparent: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    ...(decal
      ? {
          blending: CustomBlending,
          blendSrc: SrcAlphaFactor,
          blendDst: OneMinusSrcAlphaFactor,
          blendSrcAlpha: OneFactor,
          blendDstAlpha: OneMinusSrcAlphaFactor,
          depthWrite: false,
        }
      : { blending: NoBlending, depthWrite: true }),
  });
}

export class PaintingSurfaces {
  private readonly placeholderArt: DataArrayTexture;
  private readonly placeholderText: DataTexture;
  private art: Texture | null = null;
  private text: Texture | null = null;
  private textKey = "";
  private loadingArt = false;
  private artAttempted = false;
  private artRetryAt = 0;
  private disposed = false;

  readonly uniforms = {
    paintingArt: { value: null as Texture | null },
    paintingArtReady: { value: 0 },
    paintingText: { value: null as Texture | null },
    paintingTextReady: { value: 0 },
  };

  constructor() {
    this.placeholderArt = new DataArrayTexture(new Uint8Array([214, 196, 166, 255]), 1, 1, 1);
    this.placeholderArt.needsUpdate = true;
    this.placeholderText = new DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
    this.placeholderText.needsUpdate = true;
    this.uniforms.paintingArt.value = this.placeholderArt;
    this.uniforms.paintingText.value = this.placeholderText;
  }

  /** Lazily kicks off KTX2 atlas decoding (only when opaque frescoes are drawn) and builds the inscription texture. */
  ensure(renderer: WebGLRenderer, spec: PaintingAtlasSpec, needsArt = true): void {
    if (this.disposed) return;
    if (needsArt && !this.artAttempted && nowMs() >= this.artRetryAt) {
      this.artAttempted = true;
      this.loadingArt = true;
      void import("./ancient-paintings-atlas.ts")
        .then(({ loadAncientPaintingsAtlas }) => loadAncientPaintingsAtlas(renderer))
        .then((texture) => {
          if (this.disposed) { texture.dispose(); return; }
          this.art = texture;
          clearRetryPause("painting-art");
          this.uniforms.paintingArt.value = texture;
          this.uniforms.paintingArtReady.value = 1;
        })
        .catch(() => {
          this.artAttempted = false;
          this.artRetryAt = nextRetryAt("painting-art");
        })
        .finally(() => {
          this.loadingArt = false;
          for (const listener of paintingAtlasListeners) listener();
        });
    }
    if (this.textKey !== spec.key) {
      this.text?.dispose();
      this.text = null;
      this.textKey = spec.key;
      if (spec.inscriptions.length) {
        this.text = buildInscriptionAtlas(spec.inscriptions);
        this.uniforms.paintingText.value = this.text;
        this.uniforms.paintingTextReady.value = 1;
      } else {
        this.uniforms.paintingText.value = this.placeholderText;
        this.uniforms.paintingTextReady.value = 0;
      }
    }
  }

  pending(): boolean {
    return this.loadingArt;
  }

  dispose(): void {
    this.disposed = true;
    this.loadingArt = false;
    this.art?.dispose();
    this.text?.dispose();
    this.placeholderArt.dispose();
    this.placeholderText.dispose();
    this.art = null;
    this.text = null;
    this.uniforms.paintingArt.value = null;
    this.uniforms.paintingText.value = null;
    this.uniforms.paintingArtReady.value = 0;
    this.uniforms.paintingTextReady.value = 0;
  }
}
