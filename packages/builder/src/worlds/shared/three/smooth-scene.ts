// The current look draws straight to the canvas and relies on the canvas to smooth its edges. A page that opened in the
// detailed look has a canvas without that: there the finished picture is laid on whole, so four samples a pixel would
// only cost memory. When the visitor then switches to the current look, it draws here, with four samples, and is copied.
import { NearestFilter, UnsignedByteType, Vector2, WebGLRenderTarget, type RawShaderMaterial, type Texture, type WebGLRenderer } from "three";
import { ScreenPass, screenMaterial } from "./post-pass.ts";

const COPY_FRAGMENT_SHADER = `precision highp float;
uniform sampler2D tColor;
in vec2 vUv;
out vec4 fragColor;
void main() { fragColor = texture(tColor, vUv); }`;

export class SmoothScene {
  private readonly renderer: WebGLRenderer;
  private readonly screen: ScreenPass;
  private readonly copy: RawShaderMaterial = screenMaterial(COPY_FRAGMENT_SHADER, { tColor: { value: null as Texture | null } });
  private readonly size = new Vector2();
  private target: WebGLRenderTarget | null = null;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.screen = new ScreenPass(renderer);
  }

  begin(): void {
    const { x, y } = this.renderer.getDrawingBufferSize(this.size);
    if (this.target?.width !== x || this.target.height !== y) {
      this.release();
      this.target = new WebGLRenderTarget(x, y, {
        type: UnsignedByteType, samples: 4, depthBuffer: true, stencilBuffer: true, minFilter: NearestFilter, magFilter: NearestFilter,
      });
    }
    this.renderer.setRenderTarget(this.target);
    this.renderer.clear(true, true, true);
  }

  /** Lays the smoothed picture on the canvas; nothing when this picture was not begun here. */
  finish(): void {
    if (!this.target) return;
    this.copy.uniforms["tColor"]!.value = this.target.texture;
    this.screen.draw(this.copy, null, true);
  }

  /** Frees the target; the next begin() makes it again. */
  release(): void {
    this.target?.dispose();
    this.target = null;
  }

  dispose(): void {
    this.release();
    this.screen.dispose();
    this.copy.dispose();
  }
}
