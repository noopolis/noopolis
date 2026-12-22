// Planar reflection of the visible city batches. The same facade material gives the
// reflected windows their real night schedule without rebuilding the city.
import {
  Camera, DepthTexture, Matrix4, Scene, Vector2, WebGLRenderTarget,
  type BufferGeometry, type InstancedBufferGeometry, type Object3D, type Texture, type WebGLRenderer,
} from "three";
import type { RenderLook } from "../../core/index.ts";
import { renderList } from "./scene-renderer-parts.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { streetTexture } from "./street-texture.ts";
import { qualityProfile } from "./quality.ts";
import { HouseColorSurface } from "./house-colors.ts";
import { TreeDraws, type InstanceFrame } from "./tree-draws.ts";
import { TREE_CARD, type TreeFrame } from "./tree-field.ts";

const MIRROR_LIMIT = 960;
const flip = new Matrix4().makeScale(1, -1, 1);

/** Invert clip Y too, so screen derivatives still yield the wall's outward normal. */
export function mirrorProjection(projection: Matrix4, level: number, target: Matrix4): Matrix4 {
  return target.copy(flip).setPosition(0, 2 * level, 0).premultiply(projection).premultiply(flip);
}

export class CanalSurface {
  private readonly trees = new TreeDraws();
  private readonly cards = new WeakMap<TreeFrame, InstanceFrame>();
  private readonly camera = new Camera();
  private readonly scene = new Scene();
  private target = new WebGLRenderTarget(384, 240);
  private readonly houseColors = new HouseColorSurface();
  readonly uniforms = {
    streetTile: { value: null as Texture | null },
    streetFinish: { value: false },
    dutchBrick: { value: false },
    quayGreen: { value: 0 },
    sunkenCanal: { value: false },
    mirrorDepth: { value: null as DepthTexture | null },
    mirrorInverse: { value: this.camera.projectionMatrixInverse },
    canalMirror: { value: null as Texture | null },
    mirrorSize: { value: new Vector2() },
    mirrorShift: { value: new Vector2() },
    mirrorStrength: { value: 0 },
    ...this.houseColors.uniforms,
  };

  private level = 0;
  private strength = 0;

  get reflectsBanks(): boolean { return this.strength > 0 && this.uniforms.sunkenCanal.value; }

  // The rippled, lower-resolution mirror needs only the baked canopy and trunk.
  // A tree can belong to both groups during the mesh fade. Reflect it once.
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
    return !!positions && Math.abs(positions.getY(0) - this.level) < .001;
  }

  // The reflected camera can see walls hidden from the eye. Request their
  // original ranges before the main pass removes occluded geometry.
  begin(frame: SceneFrame, look: RenderLook): boolean {
    this.houseColors.update(frame, look);
    const { streetTile, streetFinish, canalMirror, mirrorStrength } = this.uniforms;
    const surface = look === "current" && frame.backdrop?.streetSurface;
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
    try {
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderList(renderer, this.camera, this.scene, objects);
    } finally {
      renderer.setRenderTarget(previous);
    }
    // gl_FragCoord in the ground pass counts scene texels, which can differ from canvas pixels.
    if (previous) mirrorSize.value.set(previous.width, previous.height);
    else renderer.getDrawingBufferSize(mirrorSize.value);
    this.uniforms.mirrorDepth.value = this.target.depthTexture;
    canalMirror.value = this.target.texture;
    mirrorStrength.value = this.strength;
  }

  pending(): boolean {
    return this.houseColors.pending();
  }

  dispose(): void {
    this.houseColors.dispose();
    this.trees.dispose();
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.uniforms.streetTile.value?.dispose();
  }
}
