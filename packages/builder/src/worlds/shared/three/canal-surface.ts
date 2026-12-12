// Planar reflection of just the visible wall batches. The same facade material gives the
// reflected windows their real night schedule without a second city or new vertex buffers.
import { Camera, Matrix4, Mesh, Scene, Vector2, WebGLRenderTarget, type Object3D, type Texture, type WebGLRenderer } from "three";
import type { RenderLook } from "../../core/index.ts";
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

  render(renderer: WebGLRenderer, camera: Camera, frame: SceneFrame, look: RenderLook, draws: readonly Object3D[]): void {
    const { streetTile, streetFinish, canalMirror, mirrorSize, mirrorStrength } = this.uniforms;
    const surface = look === "current" && frame.backdrop?.streetSurface;
    streetFinish.value = !!surface;
    mirrorStrength.value = 0;
    canalMirror.value = null;
    if (!surface) return;
    streetTile.value ??= streetTexture();
    this.uniforms.dutchBrick.value = surface.dutchBrick;
    this.uniforms.quayGreen.value = surface.quayGreen;
    const layer = surface.waterLayer;
    const strength = frame.view.perspective ? 1 : Math.min(1, (frame.view.scale - 5) / 10);
    if (strength <= 0 || qualityProfile().tier === "low") return;
    if (!frame.backdrop?.tiles.some(({ tile: { layers } }) => (layers[layer + 1] ?? 0) > (layers[layer] ?? 0))) return;
    for (const draw of draws) if (draw instanceof Mesh && draw.geometry.hasAttribute("facade")) this.scene.add(draw);
    if (!this.scene.children.length) return;
    mirrorProjection(camera.projectionMatrix, surface.waterY, this.camera.projectionMatrix);
    const previous = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.target);
      renderer.clear();
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.setRenderTarget(previous);
      this.scene.clear();
    }
    renderer.getDrawingBufferSize(mirrorSize.value);
    canalMirror.value = this.target.texture;
    mirrorStrength.value = strength;
  }

  dispose(): void {
    this.target.dispose();
    this.uniforms.streetTile.value?.dispose();
  }
}
