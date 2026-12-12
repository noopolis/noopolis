// Coordinates optional render looks ("current", "detailed", "pixel") inside SceneRenderer.
// All GPU resources for detailed and pixel looks are allocated lazily on first use. The default "current" look renders
// directly to the canvas; by night it adds a soft glow round lit windows and lamps (night-glow.ts), whose shaders warm
// with the rest and whose small targets are allocated on the first night frame.
import { Vector2, type Material, type WebGLRenderer } from "three";
import type { RenderLook } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import { DetailedPostPass } from "./detailed-post.ts";
import { generateDetailedTextures, type DetailedTextures } from "./detailed-textures.ts";
import { glowStrength, NightGlowPass } from "./night-glow.ts";
import { PixelPostPass, type SnappedPixelView } from "./pixel-post.ts";
import type { SceneMaterials } from "./scene-material.ts";

export interface LookFrameState {
  readonly look: RenderLook;
  readonly snapped: SnappedPixelView | null;
}

export class LookPipeline {
  private readonly renderer: WebGLRenderer;
  private disposed = false;
  private textures: DetailedTextures | null = null;
  private detailed: DetailedPostPass | null = null;
  private pixel: PixelPostPass | null = null;
  private glow: NightGlowPass | null = null;
  private readonly buffer = new Vector2();

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
  }

  /** Returns look-specific materials for async shader warm-up when a non-current look is active at mount. */
  warmMaterials(look: RenderLook, materials: SceneMaterials): readonly Material[] {
    if (look === "detailed") {
      this.detailed ??= new DetailedPostPass(this.renderer);
      return [materials.ground(true), materials.groundTerrain(true), materials.facade(false, true), ...this.detailed.materials()];
    }
    if (look === "pixel") {
      this.pixel ??= new PixelPostPass(this.renderer);
      return this.pixel.materials();
    }
    this.glow ??= new NightGlowPass(this.renderer);
    return this.glow.materials();
  }

  async warmTextures(look: RenderLook): Promise<void> {
    if (look !== "detailed" || this.textures || this.disposed) return;
    try {
      const { loadDetails } = await import("./basis-details.ts");
      const maps = await loadDetails(this.renderer);
      if (this.disposed || this.textures) maps.dispose();
      else this.textures = maps;
    } catch {
      // Synchronous paints and unavailable workers can still synthesize these maps on the GPU.
    }
  }

  /** Texture arrays are needed only when the detailed look is active. */
  texturesFor(look: RenderLook): DetailedTextures | null {
    if (look !== "detailed") return null;
    this.textures ??= generateDetailedTextures(this.renderer);
    return this.textures;
  }

  /** Binds and clears the look's offscreen target (or the default canvas for "current") before scene drawing. */
  beginScene(look: RenderLook, view: AxisView, ratio: number): LookFrameState {
    if (look === "detailed") {
      this.detailed ??= new DetailedPostPass(this.renderer);
      this.detailed.begin(view.w * ratio, view.h * ratio);
      return { look, snapped: null };
    }
    if (look === "pixel") {
      this.pixel ??= new PixelPostPass(this.renderer);
      const snapped = this.pixel.begin(view);
      return { look, snapped };
    }
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
    return { look, snapped: null };
  }

  /** Resolves post-processing onto the canvas after the main 3D scene has rendered. */
  finishScene(state: LookFrameState, view: AxisView, reach: number, nightGlow: number): void {
    if (state.look === "detailed") {
      this.detailed?.finish(view.w, view.h, view.scale, reach, nightGlow);
    } else if (state.look === "pixel" && state.snapped) {
      this.pixel?.finish(view, state.snapped, reach, nightGlow);
    } else if (state.look === "current" && glowStrength(nightGlow)) {
      this.glow ??= new NightGlowPass(this.renderer);
      const size = this.renderer.getDrawingBufferSize(this.buffer);
      this.glow.apply(size.x, size.y, nightGlow);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.textures?.dispose();
    this.detailed?.dispose();
    this.pixel?.dispose();
    this.glow?.dispose();
    this.glow = null;
    this.textures = null;
    this.detailed = null;
    this.pixel = null;
  }
}
