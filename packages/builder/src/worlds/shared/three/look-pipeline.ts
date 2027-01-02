// Coordinates optional render looks ("current", "detailed", "pixel") and the cel shading filter inside SceneRenderer.
// All GPU resources for detailed and pixel looks are allocated lazily on first use. The "current" look renders
// directly to the canvas; by night it adds a soft glow round lit windows and lamps (night-glow.ts), whose shaders warm
// with the rest and whose small targets are allocated on the first night frame. Cel shading over the current look
// draws the scene into its own target and lays it on the canvas in one pass (cel-post.ts); over the pixel look it
// switches the pixel quantize pass to its cel variant. With cel shading off neither runs nor allocates anything.
import { Vector2, type Camera, type Material, type Matrix4, type Object3D, type Scene, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { celShadingFor, chosenLook, cinematicLighting, type RenderLook } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import type { ExposureContext } from "./auto-exposure.ts";
import { CelPostPass } from "./cel-post.ts";
import { CinematicPostPass } from "./cinematic-post.ts";
import { DetailedPostPass } from "./detailed-post.ts";
import type { DetailedTextures } from "./detailed-textures.ts";
import { qualityProfile, zoomDetail, type ZoomView } from "./quality.ts";
import { glowStrength, NightGlowPass } from "./night-glow.ts";
import { PixelPostPass, type SnappedPixelView } from "./pixel-post.ts";
import type { SceneMaterials } from "./scene-material.ts";
import { SmoothScene } from "./smooth-scene.ts";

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
  private loading = false;
  private failed = false;
  private arrived = -Infinity;
  private nearAt = -Infinity;
  private overviewTimer: ReturnType<typeof setTimeout> | undefined;
  private amount = 0;
  get surfaceAmount(): number { return this.amount; }
  get streaming(): boolean { return this.loading || (this.textures !== null && this.amount < 1); }
  private detailed: DetailedPostPass | null = null;
  private pixel: PixelPostPass | null = null;
  private glow: NightGlowPass | null = null;
  private cel: CelPostPass | null = null;
  private cinematic: CinematicPostPass | null = null;
  private smooth: SmoothScene | null = null;
  private readonly buffer = new Vector2();
  private sceneTarget: WebGLRenderTarget | null = null;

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

  async warmTextures(look: RenderLook, stream = false): Promise<void> {
    if (look !== "detailed" || this.loading || this.failed || this.textures || this.disposed || (!stream && !chosenLook())) return;
    this.loading = true;
    try {
      const { loadDetails } = await import("./basis-details.ts");
      const maps = await loadDetails(this.renderer);
      if (this.disposed || this.textures) maps.dispose();
      else this.textures = maps;
    } catch {
      // Keep procedural shader sources off the opening path. If both loads fail, keep the base surface.
      try {
        if (this.disposed) return;
        const { generateDetailedTextures } = await import("./detailed-textures.ts");
        if (!this.disposed) this.textures = generateDetailedTextures(this.renderer);
      } catch { this.failed = true; }
    } finally {
      this.loading = false;
      if (stream) this.arrived = performance.now();
    }
  }

  /** Keep the film tone and base colours while the complete albedo and normal pair arrives. */
  texturesFor(look: RenderLook, view: ZoomView): DetailedTextures | null {
    if (look !== "detailed") { this.amount = 1; return null; }
    const zoom = zoomDetail(this.renderer.domElement, view), now = performance.now();
    if (zoom > 0) {
      this.nearAt = now;
      clearTimeout(this.overviewTimer); this.overviewTimer = undefined;
    } else if (this.textures && !chosenLook()) {
      if (now - this.nearAt >= 1500) { this.releaseTextures(); this.amount = 0; return null; }
      this.overviewTimer ??= setTimeout(() => { this.overviewTimer = undefined; if (!this.disposed && !chosenLook()) this.releaseTextures(); }, 1500);
    }
    if (!this.textures) {
      if (!this.loading && !this.failed && zoom) void this.warmTextures(look, !chosenLook());
      this.amount = 0;
      return null;
    }
    this.amount = Math.min(1, (now - this.arrived) / 220);
    return this.textures;
  }

  private releaseTextures(): void {
    clearTimeout(this.overviewTimer); this.overviewTimer = undefined;
    this.textures?.dispose();
    this.textures = null;
    this.arrived = -Infinity;
  }

  /** Binds and clears the look's offscreen target (or the default canvas for "current") before scene drawing. */
  beginScene(look: RenderLook, view: AxisView, ratio: number, cel = false): LookFrameState {
    if (look === "detailed") {
      this.detailed ??= new DetailedPostPass(this.renderer);
      this.smooth?.release();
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
    if (qualityProfile().antialias && !this.renderer.getContextAttributes()?.antialias) (this.smooth ??= new SmoothScene(this.renderer)).begin();
    else {
      this.smooth?.release();
      this.renderer.setRenderTarget(null);
      this.renderer.clear();
    }
    return { look, cel, cinematic: false, ratio, snapped: null };
  }

  /** A download finishes between frames, with the canvas bound. Link for the scene's actual colour space.
   * Only the initial compile reads the target. Restore it before waiting for the programs. */
  compileCharacter(object: Object3D, camera: Camera, lights: Scene): Promise<unknown> {
    const before = this.renderer.getRenderTarget();
    if (before === this.sceneTarget) return this.renderer.compileAsync(object, camera, lights);
    try {
      this.renderer.setRenderTarget(this.sceneTarget);
      return this.renderer.compileAsync(object, camera, lights);
    } finally {
      this.renderer.setRenderTarget(before);
    }
  }

  /** Resolves post-processing onto the canvas after the main 3D scene has rendered. */
  finishScene(state: LookFrameState, view: AxisView, reach: number, nightGlow: number, projInv?: Matrix4, exposure?: Omit<ExposureContext, "view" | "nightGlow">): void {
    this.sceneTarget = this.renderer.getRenderTarget();
    if (state.look === "detailed") {
      this.detailed?.finish(view.w, view.h, view.scale, reach, nightGlow, { view, nightGlow, ...exposure }, projInv);
    } else if (state.look === "pixel" && state.snapped) {
      this.pixel?.finish(view, state.snapped, reach, nightGlow, state.cel);
    } else if (state.look === "current") {
      if (state.cel) this.cel?.finish(view, state.ratio, reach, nightGlow);
      else if (state.cinematic && projInv) this.cinematic?.finish(view, reach, nightGlow, projInv);
      else this.smooth?.finish();
      if (!glowStrength(nightGlow)) return;
      this.glow ??= new NightGlowPass(this.renderer);
      const size = this.renderer.getDrawingBufferSize(this.buffer);
      this.glow.apply(size.x, size.y, nightGlow);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.sceneTarget = null;
    this.releaseTextures();
    this.detailed?.dispose();
    this.pixel?.dispose();
    this.glow?.dispose();
    this.cel?.dispose();
    this.cinematic?.dispose();
    this.smooth?.dispose();
    this.smooth = null;
    this.glow = null;
    this.cel = null;
    this.cinematic = null;
    this.textures = null;
    this.detailed = null;
    this.pixel = null;
  }
}
