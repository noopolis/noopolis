// Planar reflection of just the visible wall batches. The same facade material gives the
// reflected windows their real night schedule without a second city or new vertex buffers.
import { Camera, Matrix4, Scene, Vector2, WebGLRenderTarget, type Object3D, type Texture, type WebGLRenderer } from "three";
import type { RenderLook } from "../../core/index.ts";
import { renderList } from "./scene-renderer-parts.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { streetTexture } from "./street-texture.ts";
import { qualityProfile } from "./quality.ts";

const flip = new Matrix4().makeScale(1, -1, 1);

/** Invert clip Y too, so screen derivatives still yield the wall's outward normal. */
export function mirrorProjection(projection: Matrix4, level: number, target: Matrix4): Matrix4 {
  return target.copy(flip).setPosition(0, 2 * level, 0).premultiply(projection).premultiply(flip);
}

export class CanalSurface {
  private readonly camera = new Camera();
  private readonly scene = new Scene();
  private readonly target = new WebGLRenderTarget(384, 240);
  readonly uniforms = {
    streetTile: { value: null as Texture | null },
    streetFinish: { value: false },
    dutchBrick: { value: false },
    quayGreen: { value: 0 },
    canalMirror: { value: null as Texture | null },
    mirrorSize: { value: new Vector2() },
    mirrorStrength: { value: 0 },
  };

  private level = 0;
  private strength = 0;

  // The reflected camera can see walls hidden from the eye. Request their
  // original ranges before the main pass removes occluded geometry.
  begin(frame: SceneFrame, look: RenderLook): boolean {
    const { streetTile, streetFinish, canalMirror, mirrorStrength } = this.uniforms;
    const surface = look === "current" && frame.backdrop?.streetSurface;
    streetFinish.value = !!surface;
    mirrorStrength.value = 0;
    canalMirror.value = null;
    if (!surface) return false;
    streetTile.value ??= streetTexture();
    this.uniforms.dutchBrick.value = surface.dutchBrick;
    this.uniforms.quayGreen.value = surface.quayGreen;
    const layer = surface.waterLayer;
    const strength = frame.view.perspective ? 1 : Math.min(1, (frame.view.scale - 5) / 10);
    if (strength <= 0 || qualityProfile().tier === "low") return false;
    if (!frame.backdrop?.tiles.some(({ tile: { layers } }) => (layers[layer + 1] ?? 0) > (layers[layer] ?? 0))) return false;
    this.level = surface.waterY;
    this.strength = strength;
    return true;
  }

  render(renderer: WebGLRenderer, camera: Camera, walls: Object3D[]): void {
    if (!walls.length) return;
    const { canalMirror, mirrorSize, mirrorStrength } = this.uniforms;
    mirrorProjection(camera.projectionMatrix, this.level, this.camera.projectionMatrix);
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderList(renderer, this.camera, this.scene, walls);
    } finally {
      renderer.setRenderTarget(previous);
    }
    renderer.getDrawingBufferSize(mirrorSize.value);
    canalMirror.value = this.target.texture;
    mirrorStrength.value = this.strength;
  }

  dispose(): void {
    this.target.dispose();
    this.uniforms.streetTile.value?.dispose();
  }
}
