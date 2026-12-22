// Planar reflection of the visible city batches. The same facade material gives the
// reflected windows their real night schedule without rebuilding the city.
import {
  Camera, Color, DepthTexture, Matrix4, Scene, UnsignedByteType, Vector2, WebGLRenderTarget,
  type BufferGeometry, type InstancedBufferGeometry, type Object3D, type Texture, type WebGLRenderer,
} from "three";
import type { RenderLook } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import type { Bounds3 } from "./occlusion.ts";
import { renderList } from "./scene-renderer-parts.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { streetTexture } from "./street-texture.ts";
import { qualityProfile } from "./quality.ts";
import { TreeDraws, type InstanceFrame } from "./tree-draws.ts";
import { TREE_CARD, type TreeFrame } from "./tree-field.ts";
import { waterNormalMap } from "./water-normal-map.ts";

const MIRROR_LIMIT = 960;
const PHONE_MIRROR_LIMIT = 320;
const REFLECT_RANGE = 62.5; // 150 m in city units (2.4 m / unit)
const SLOW_FRAME_MS = 25;
const flip = new Matrix4().makeScale(1, -1, 1);

/** The centre of a tile and half its size. */
type ReflectBounds = Pick<Bounds3, "x" | "z" | "dx" | "dz">;
export interface BeginMirrorOptions {
  /** How much of the mirror the water in view needs, 0 (none) to 1. */
  readonly waterInView?: () => number;
  readonly defer?: boolean;
  readonly nowMs?: number;
}

/** Invert clip Y too, so screen derivatives still yield the wall's outward normal. */
export function mirrorProjection(projection: Matrix4, level: number, target: Matrix4): Matrix4 {
  return target.copy(flip).setPosition(0, 2 * level, 0).premultiply(projection).premultiply(flip);
}

/** True when a perspective view's frustum can still intersect the horizontal water plane. */
export function waterPlaneInView(view: AxisView, waterY: number): boolean {
  const { perspective, front, down, h } = view;
  if (!perspective) return true;
  const eyeY = perspective.eye[1] ?? 0;
  if (eyeY < waterY - 0.25) return false;
  if (eyeY <= waterY) return true;
  const halfTan = h / (2 * Math.max(1e-3, perspective.focal));
  const lowestRayY = -(front[1] ?? 0) + halfTan * (down[1] ?? -1);
  return lowestRayY < -1e-4;
}

function viewFocusXZ(view: AxisView): readonly [number, number] {
  if (view.perspective) return [view.perspective.eye[0] ?? 0, view.perspective.eye[2] ?? 0];
  const { right: r, down: d, scale, ox, oy, w, h } = view;
  const u = (w * 0.5 - ox) / scale, v = (h * 0.5 - oy) / scale;
  const det = r[0] * d[2] - r[2] * d[0];
  if (Math.abs(det) < 1e-6) return [0, 0];
  return [(u * d[2] - v * r[2]) / det, (r[0] * v - d[0] * u) / det];
}

export class CanalSurface {
  private readonly trees = new TreeDraws();
  private readonly cards = new WeakMap<TreeFrame, InstanceFrame>();
  private readonly camera = new Camera();
  private readonly scene = new Scene();
  private readonly savedClear = new Color();
  private target = new WebGLRenderTarget(384, 240);
  readonly uniforms = {
    streetTile: { value: null as Texture | null },
    streetFinish: { value: false },
    dutchBrick: { value: false },
    quayGreen: { value: 0 },
    sunkenCanal: { value: false },
    planarWater: { value: false },
    waterNormal: { value: null as Texture | null },
    mirrorDepth: { value: null as DepthTexture | null },
    mirrorProject: { value: this.camera.projectionMatrix },
    mirrorInverse: { value: this.camera.projectionMatrixInverse },
    canalMirror: { value: null as Texture | null },
    mirrorSize: { value: new Vector2() },
    mirrorShift: { value: new Vector2() },
    mirrorStrength: { value: 0 },
  };

  private level = 0;
  private strength = 0;
  private drawing = false;
  private focusX = 0;
  private focusZ = 0;
  private lastFx = NaN;
  private lastFz = NaN;
  private lastFrontX = 0;
  private lastFrontY = 0;
  private lastFrontZ = 0;
  private renderFx = NaN;
  private renderFz = NaN;
  private renderFrontX = 0;
  private renderFrontY = 0;
  private renderFrontZ = 0;
  private lastBeginMs = 0;
  private emaMs = 16.7;
  private planarTick = 0;
  private planarReady = false;

  get reflectsBanks(): boolean {
    return this.drawing && this.strength > 0 && (this.uniforms.sunkenCanal.value || this.uniforms.planarWater.value);
  }

  get planarActive(): boolean { return this.uniforms.planarWater.value; }

  /** True when a tile should be drawn into the planar reflection pass (<= 150 m, LOD < 3). */
  withinReflectRange(bounds?: ReflectBounds, tileLevel?: number): boolean {
    if (!this.uniforms.planarWater.value) return true;
    if (tileLevel !== undefined && tileLevel >= 3) return false;
    if (!bounds) return true;
    const dx = Math.max(0, Math.abs(this.focusX - bounds.x) - bounds.dx), dz = Math.max(0, Math.abs(this.focusZ - bounds.z) - bounds.dz);
    return dx * dx + dz * dz <= REFLECT_RANGE * REFLECT_RANGE;
  }

  // The rippled, lower-resolution mirror needs only the baked canopy and trunk.
  // Build the card list once per TreeFrame so moving cameras never rebuild or re-upload tree buffers.
  treeCards(frame?: TreeFrame | null): readonly InstancedBufferGeometry[] {
    if (!frame) return this.trees.draw(null);
    let cards = this.cards.get(frame);
    if (!cards) {
      const ids = new Set<number>();
      for (const group of frame.groups) for (const id of group.trees) ids.add(id);
      cards = { source: frame.source, instances: frame.instances, groups: ids.size ? [{ model: TREE_CARD, trees: Int32Array.from(ids) }] : [] };
      this.cards.set(frame, cards);
    }
    return this.trees.draw(cards);
  }

  // Traffic is instanced by shape. Only hulls are placed at the waterline.
  reflectsHull(batch: BufferGeometry): boolean {
    const positions = batch.getAttribute("itemAtScale");
    if (!positions || Math.abs(positions.getY(0) - this.level) >= .001) return false;
    if (!this.uniforms.planarWater.value) return true;
    const dx = positions.getX(0) - this.focusX;
    const dz = positions.getZ(0) - this.focusZ;
    return dx * dx + dz * dz <= REFLECT_RANGE * REFLECT_RANGE;
  }

  // The reflected camera can see walls hidden from the eye. Request their
  // original ranges before the main pass removes occluded geometry.
  begin(frame: SceneFrame, look: RenderLook, options?: BeginMirrorOptions): boolean {
    const { streetTile, streetFinish, canalMirror, mirrorStrength, planarWater, waterNormal } = this.uniforms;
    const rawSurface = frame.backdrop?.streetSurface;
    const wantPlanar = look === "detailed" && !!rawSurface?.planarWater;
    planarWater.value = wantPlanar;
    this.drawing = false;

    if (wantPlanar && rawSurface) {
      streetFinish.value = false;
      this.uniforms.sunkenCanal.value = false;
      waterNormal.value ??= waterNormalMap();
      const layer = rawSurface.waterLayer;
      const { w, h, perspective, front, scale } = frame.view, { tier } = qualityProfile();
      const canSeePlane = waterPlaneInView(frame.view, rawSurface.waterY);
      const hasWaterTile = canSeePlane && !!frame.backdrop?.tiles.some(({ tile }) =>
        (tile.layers[layer + 1] ?? 0) > (tile.layers[layer] ?? 0),
      );
      const strength = (perspective ? 1 : Math.min(1, (scale - 2.5) / 3.5)) * (hasWaterTile ? options?.waterInView?.() ?? 1 : 0);
      if (strength <= 0) {
        this.uniforms.mirrorDepth.value = null;
        this.strength = mirrorStrength.value = 0;
        canalMirror.value = null;
        this.planarReady = false;
        this.trees.draw(null);
        return false;
      }
      const now = options?.nowMs ?? (typeof performance !== "undefined" ? performance.now() : 0);
      if (this.lastBeginMs > 0 && now > this.lastBeginMs) {
        const dt = now - this.lastBeginMs;
        if (dt < 120) this.emaMs = this.emaMs * 0.8 + dt * 0.2;
      }
      this.lastBeginMs = now;
      const [fx, fz] = viewFocusXZ(frame.view);
      const frontX = front[0] ?? 0, frontY = front[1] ?? 0, frontZ = front[2] ?? 0;
      const moving = Number.isFinite(this.lastFx) && (
        Math.hypot(fx - this.lastFx, fz - this.lastFz) > 0.01
        || Math.abs(frontX - this.lastFrontX) + Math.abs(frontY - this.lastFrontY) + Math.abs(frontZ - this.lastFrontZ) > 0.002
      );
      const jumped = !Number.isFinite(this.renderFx)
        || Math.hypot(fx - this.renderFx, fz - this.renderFz) > 10
        || (frontX * this.renderFrontX + frontY * this.renderFrontY + frontZ * this.renderFrontZ) < 0.85;
      this.lastFx = fx; this.lastFz = fz;
      this.lastFrontX = frontX; this.lastFrontY = frontY; this.lastFrontZ = frontZ;
      this.focusX = fx; this.focusZ = fz;
      const isPhone = tier === "low";
      const width = Math.min(isPhone ? PHONE_MIRROR_LIMIT : MIRROR_LIMIT, Math.max(1, Math.round(w * (isPhone ? 0.25 : 0.5))));
      const height = Math.max(1, Math.round(h * (width / Math.max(1, w))));
      const resized = width !== this.target.width || height !== this.target.height || !this.target.depthTexture;
      if (resized) {
        this.target.dispose();
        this.target = new WebGLRenderTarget(width, height, {
          type: UnsignedByteType,
          depthTexture: new DepthTexture(width, height),
        });
        this.planarReady = false;
        this.planarTick = 0;
      }
      this.level = rawSurface.waterY;
      this.strength = strength;
      this.planarTick++;
      const halfRate = isPhone || moving || this.emaMs > SLOW_FRAME_MS;
      const reuse = this.planarReady && !jumped && (!!options?.defer || (halfRate && (this.planarTick & 1) === 0));
      // Reuse the cached mirror cleanly: nothing is cleared or queued, and mirrorProject locks reflections to world space.
      if (reuse) {
        this.uniforms.mirrorDepth.value = this.target.depthTexture;
        canalMirror.value = this.target.texture;
        mirrorStrength.value = strength;
        return false;
      }
      this.drawing = true;
      this.planarReady = false; // Only a finished render may be reused.
      this.renderFx = fx; this.renderFz = fz;
      this.renderFrontX = frontX; this.renderFrontY = frontY; this.renderFrontZ = frontZ;
      this.uniforms.mirrorDepth.value = null;
      mirrorStrength.value = 0;
      canalMirror.value = null;
      return true;
    }

    this.planarReady = false;
    this.lastBeginMs = 0;
    this.emaMs = 16.7;
    this.lastFx = this.renderFx = NaN;
    this.trees.draw(null);
    const surface = look === "current" && rawSurface;
    streetFinish.value = !!surface;
    const sunken = !!surface && !!frame.backdrop?.sunken;
    this.uniforms.sunkenCanal.value = sunken;
    this.uniforms.mirrorDepth.value = null;
    this.strength = mirrorStrength.value = 0;
    canalMirror.value = null;
    if (!surface) return false;
    streetTile.value ??= streetTexture();
    this.uniforms.dutchBrick.value = surface.dutchBrick;
    this.uniforms.quayGreen.value = surface.quayGreen;
    const layer = surface.waterLayer;
    const { w, h, perspective, scale } = frame.view, { tier } = qualityProfile();
    // A narrow phone still resolves the quays. Limit the visible width to
    // 320 world units and keep the fade independent of dynamic resolution.
    const density = scale * Math.min(1.5, MIRROR_LIMIT / w);
    const strength = perspective ? 1 : Math.min(1, sunken ? (density - 3) / 3 : (scale - 5) / 10);
    if (strength <= 0 || tier === "low") return false;
    if (!frame.backdrop?.tiles.some(({ tile: { layers } }) => (layers[layer + 1] ?? 0) > (layers[layer] ?? 0))) return false;
    // Half a sample per CSS pixel at HD. Keep the mirror independent of
    // supersampling and the live resolution governor to avoid reallocations.
    const densityCap = tier === "high" ? MIRROR_LIMIT : 384;
    const factor = Math.min(1, densityCap / Math.max(w, h));
    const width = sunken ? Math.max(1, Math.round(w * factor)) : 384;
    const height = sunken ? Math.max(1, Math.round(h * factor)) : 240;
    if (width !== this.target.width || height !== this.target.height || !!this.target.depthTexture !== sunken) {
      this.target.depthTexture?.dispose();
      this.target.dispose();
      this.target = new WebGLRenderTarget(width, height, sunken ? { depthTexture: new DepthTexture(width, height) } : {});
    }
    this.level = surface.waterY;
    this.strength = strength;
    this.drawing = true;
    return true;
  }

  render(renderer: WebGLRenderer, camera: Camera, objects: Object3D[]): void {
    if (!objects.length) return;
    const { canalMirror, mirrorSize, mirrorShift, mirrorStrength } = this.uniforms;
    mirrorProjection(camera.projectionMatrix, this.level, this.camera.projectionMatrix);
    const m = this.camera.projectionMatrix.elements;
    if (m[15] === 1) {
      // Lock orthographic reflection texels to the world grid across whole-pixel CSS pans
      // so reduced-size mirror colour and nearest-filtered depth do not shimmer.
      const halfW = this.target.width * 0.5, halfH = this.target.height * 0.5;
      const tx = Math.round(m[12]! * halfW) / halfW;
      const ty = Math.round(m[13]! * halfH) / halfH;
      mirrorShift.value.set((tx - m[12]!) * 0.5, (ty - m[13]!) * 0.5);
      m[12] = tx;
      m[13] = ty;
    } else {
      mirrorShift.value.set(0, 0);
    }
    if (this.target.depthTexture) this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    const previous = renderer.getRenderTarget();
    const hasClear = typeof renderer.getClearColor === "function" && typeof renderer.setClearColor === "function";
    const savedAlpha = hasClear ? renderer.getClearAlpha() : 1;
    if (hasClear) {
      renderer.getClearColor(this.savedClear);
      renderer.setClearColor(0x000000, 0);
    }
    try {
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderList(renderer, this.camera, this.scene, objects);
    } finally {
      if (hasClear) renderer.setClearColor(this.savedClear, savedAlpha);
      renderer.setRenderTarget(previous);
    }
    // gl_FragCoord in the ground pass counts scene texels, which can differ from canvas pixels.
    if (previous) mirrorSize.value.set(previous.width, previous.height);
    else renderer.getDrawingBufferSize(mirrorSize.value);
    this.uniforms.mirrorDepth.value = this.target.depthTexture;
    canalMirror.value = this.target.texture;
    mirrorStrength.value = this.strength;
    if (this.uniforms.planarWater.value) this.planarReady = true;
  }

  dispose(): void {
    this.drawing = false;
    this.planarReady = false;
    this.lastBeginMs = 0;
    this.lastFx = this.renderFx = NaN;
    this.trees.dispose();
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.uniforms.streetTile.value?.dispose();
    this.uniforms.streetTile.value = null;
    this.uniforms.waterNormal.value?.dispose();
    this.uniforms.waterNormal.value = null;
    this.uniforms.canalMirror.value = null;
    this.uniforms.mirrorDepth.value = null;
  }
}
