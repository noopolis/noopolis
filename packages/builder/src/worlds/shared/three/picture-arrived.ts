// Asks the graphics card if the last step of a picture, which lays the finished scene on the canvas, painted any pixel.
// Some drivers drop a single draw without an error. The cleared canvas then stays empty until the next paint, which on
// a quiet map can take seconds. That step covers every pixel, so an answer of none means it was lost: paint again.
import type { Material, WebGLRenderer } from "three";

/** A card that always answers none gets this many extra paints, not an endless run of them. */
const MOST_AGAIN = 2;

export class PictureArrived {
  private gl: WebGL2RenderingContext | null = null;
  private query: WebGLQuery | null = null;
  private counting = false;
  private poll: number | undefined;
  private lost = 0;
  private again: (() => void) | undefined;

  /** Count what these screen passes draw straight to the canvas. */
  watch(materials: readonly Material[]): void {
    for (const material of materials) material.onBeforeRender = (renderer) => this.begin(renderer);
  }

  /** Before the passes of a picture: how to paint it once more. Without that, or outside a page, nothing is asked. */
  expect(again: (() => void) | undefined): void {
    this.again = typeof requestAnimationFrame === "function" ? again : undefined;
  }

  private begin(renderer: WebGLRenderer): void {
    if (!this.again || this.counting || renderer.getRenderTarget()) return;
    const gl = this.gl = renderer.getContext() as WebGL2RenderingContext;
    // A newer picture replaces the question about the one before it.
    gl.beginQuery(gl.ANY_SAMPLES_PASSED, this.query ??= gl.createQuery()!);
    this.counting = true;
  }

  /** After the passes. The answer comes a frame or two later. */
  end(): void {
    if (!this.counting) return;
    this.gl!.endQuery(this.gl!.ANY_SAMPLES_PASSED);
    this.counting = false;
    this.poll ??= requestAnimationFrame(this.read);
  }

  private readonly read = (): void => {
    this.poll = undefined;
    const { gl, query } = this;
    if (!gl || !query || gl.isContextLost()) return;
    if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
      this.poll = requestAnimationFrame(this.read);
      return;
    }
    if (gl.getQueryParameter(query, gl.QUERY_RESULT)) this.lost = 0;
    else if (this.lost++ < MOST_AGAIN) this.again?.();
  };

  dispose(): void {
    if (this.poll !== undefined) cancelAnimationFrame(this.poll);
    this.gl?.deleteQuery(this.query);
    this.poll = this.again = undefined;
    this.gl = this.query = null;
  }
}
