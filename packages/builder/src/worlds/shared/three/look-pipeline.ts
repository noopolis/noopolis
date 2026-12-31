// Coordinates optional render looks ("current", "detailed", "pixel") and the cel shading filter inside SceneRenderer.
// All GPU resources for detailed and pixel looks are allocated lazily on first use. The default "current" look renders
// directly to the canvas; by night it adds a soft glow round lit windows and lamps (night-glow.ts), whose shaders warm
// with the rest and whose small targets are allocated on the first night frame. Cel shading over the current look
// draws the scene into its own target and lays it on the canvas in one pass (cel-post.ts); over the pixel look it
// switches the pixel quantize pass to its cel variant. With cel shading off neither runs nor allocates anything.
import { Vector2, type Material, type Matrix4, type WebGLRenderer } from "three";
import { celShadingFor, cinematicLighting, type RenderLook } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import type { ExposureContext } from "./auto-exposure.ts";
import { CelPostPass } from "./cel-post.ts";
import { CinematicPostPass } from "./cinematic-post.ts";
import { DetailedPostPass } from "./detailed-post.ts";
import { generateDetailedTextures, type DetailedTextures } from "./detailed-textures.ts";
import { glowStrength, NightGlowPass } from "./night-glow.ts";
import { PixelPostPass, type SnappedPixelView } from "./pixel-post.ts";
import type { SceneMaterials } from "./scene-material.ts";

export interface LookFrameState {
  readonly look: RenderLook;
  readonly cel: boolean;
  readonly cinematic: boolean;
  readonly ratio: number;
  readonly snapped: SnappedPixelView | null;
}

export class LookPipeline {
  private readonly renderer: WebGLRenderer;
  private disposed = false;
  private textures: DetailedTextures | null = null;
  private detailed: DetailedPostPass | null = null;
  private pixel: PixelPostPass | null = null;
  private glow: NightGlowPass | null = null;
  private cel: CelPostPass | null = null;
  private cinematic: CinematicPostPass | null = null;
  private readonly buffer = new Vector2();

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
  }

  /** Returns look-specific materials for async shader warm-up at mount, with cel shading's when it is on. */
  warmMaterials(look: RenderLook, materials: SceneMaterials, cel = celShadingFor(look)): readonly Material[] {
    if (look === "detailed") {
      this.detailed ??= new DetailedPostPass(this.renderer);
      return [materials.ground(true), materials.groundTerrain(true), materials.facade(false, true), ...this.detailed.materials()];
    }
    if (look === "pixel") {
      this.pixel ??= new PixelPostPass(this.renderer);
      return this.pixel.materials(cel);
    }
    this.glow ??= new NightGlowPass(this.renderer);
    const base: Material[] = [...this.glow.materials()];
    if (cel) {
      this.cel ??= new CelPostPass(this.renderer);
      base.push(...this.cel.materials());
    } else if (cinematicLighting()) {
      this.cinematic ??= new CinematicPostPass(this.renderer);
      base.push(...this.cinematic.materials());
    }
    return base;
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
  beginScene(look: RenderLook, view: AxisView, ratio: number, cel = false): LookFrameState {
    if (look === "detailed") {
      this.detailed ??= new DetailedPostPass(this.renderer);
      this.detailed.begin(view.w * ratio, view.h * ratio);
      return { look, cel: false, cinematic: false, ratio, snapped: null };
    }
    if (look === "pixel") {
      this.pixel ??= new PixelPostPass(this.renderer);
      const snapped = this.pixel.begin(view);
      return { look, cel, cinematic: false, ratio, snapped };
    }
    if (cel) {
      this.cinematic?.release();
      this.cel ??= new CelPostPass(this.renderer);
      this.cel.begin();
      return { look, cel, cinematic: false, ratio, snapped: null };
    }
    this.cel?.release();
    if (cinematicLighting()) {
      this.cinematic ??= new CinematicPostPass(this.renderer);
      this.cinematic.begin(view.w * ratio, view.h * ratio);
      return { look, cel: false, cinematic: true, ratio, snapped: null };
    }
    this.cinematic?.release();
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
    return { look, cel, cinematic: false, ratio, snapped: null };
  }

  /** Resolves post-processing onto the canvas after the main 3D scene has rendered. */
  finishScene(state: LookFrameState, view: AxisView, reach: number, nightGlow: number, projInv?: Matrix4, exposure?: Omit<ExposureContext, "view" | "nightGlow">): void {
    if (state.look === "detailed") {
      this.detailed?.finish(view.w, view.h, view.scale, reach, nightGlow, { view, nightGlow, ...exposure }, projInv);
    } else if (state.look === "pixel" && state.snapped) {
      this.pixel?.finish(view, state.snapped, reach, nightGlow, state.cel);
    } else if (state.look === "current") {
      if (state.cel) this.cel?.finish(view, state.ratio, reach, nightGlow);
      else if (state.cinematic && projInv) this.cinematic?.finish(view, reach, nightGlow, projInv);
      if (!glowStrength(nightGlow)) return;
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
    this.cel?.dispose();
    this.cinematic?.dispose();
    this.glow = null;
    this.cel = null;
    this.cinematic = null;
    this.textures = null;
    this.detailed = null;
    this.pixel = null;
  }
}
