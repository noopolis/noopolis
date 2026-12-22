// Asks the graphics card if any pixel of the canal water reaches the picture. Walls, trees, hedges and sheds all count
// as cover, because the water is counted against the finished depth. The answer comes a frame or two later.
import { type Camera, type Material, type Mesh, type Object3D, Scene, type WebGLRenderer } from "three";
import { renderList } from "./scene-renderer-parts.ts";

export class WaterSeen {
  /** The last answer. A new view counts as seen until its own answer is in. */
  seen = true;
  private readonly scene = new Scene();
  private gl: WebGL2RenderingContext | null = null;
  private query: WebGLQuery | null = null;
  private pending = false;
  private asking = false;
  private held: Object3D[] = [];

  /** Start a frame. `open` says if any water may be in view, `cut` that the camera jumped. */
  begin(open: boolean, cut: boolean): boolean {
    this.held = [];
    this.asking = open;
    const { gl, query } = this;
    if (cut || !open || !gl) {
      this.forget();
      return this.seen = open;
    }
    if (query && this.pending && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
      this.seen = !!gl.getQueryParameter(query, gl.QUERY_RESULT);
      this.pending = false;
    }
    return this.seen;
  }

  /** Take the water that `draw` adds to the list. Unseen water leaves the list and draws last, so it needs no second draw. */
  hold(list: Object3D[], draw: () => void): void {
    const from = list.length;
    draw();
    if (!this.asking) return;
    this.held = this.seen ? list.slice(from) : list.splice(from);
    if (!this.held.length) this.seen = false; // Large walls hide every tile with water.
  }

  /** Count the water against the finished scene. Seen water is on the picture already, so its count paints nothing. */
  count(renderer: WebGLRenderer, camera: Camera): void {
    const { held, seen, pending } = this;
    if (!held.length || (seen && pending)) return;
    const gl = this.gl = renderer.getContext() as WebGL2RenderingContext;
    const paint = (on: boolean): void => {
      for (const mesh of held) {
        const material = (mesh as Mesh).material as Material;
        material.colorWrite = material.depthWrite = on;
      }
    };
    if (!pending) gl.beginQuery(gl.ANY_SAMPLES_PASSED, this.query ??= gl.createQuery()!);
    if (seen) paint(false);
    try {
      renderList(renderer, camera, this.scene, held);
    } finally {
      if (seen) paint(true);
      if (!pending) gl.endQuery(gl.ANY_SAMPLES_PASSED);
    }
    this.pending = true;
  }

  // An answer still on its way belongs to the old view.
  private forget(): void {
    if (this.pending) {
      this.gl?.deleteQuery(this.query);
      this.query = null;
    }
    this.pending = false;
  }

  dispose(): void {
    this.gl?.deleteQuery(this.query);
    this.query = this.gl = null;
    this.pending = false;
    this.held = [];
  }
}
