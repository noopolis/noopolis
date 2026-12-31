// One WebGL renderer on an engine's canvas: sized to the pane at the device pixel ratio (at most 2),
// transparent so the pane's sky shows through, and torn down so no GPU resource outlives the view.
import { Color, Line, Mesh, type Material, type Object3D, type WebGLRenderer } from "three";
import { measuringZoom } from "../../core/index.ts";
import { qualityProfile, renderRatio } from "./quality.ts";
import { webglRenderer } from "./webgl-renderer.ts";

export interface GpuMemory { geometries: number; textures: number; calls?: number; triangles?: number }

export interface Surface {
  readonly renderer: WebGLRenderer;
  // Matches the drawing buffer to the canvas size in CSS pixels at a pixel ratio (by default the device's, capped
  // by the display tier and scaled by dynamic resolution); false when there is nothing to draw on.
  // With `hold` a smaller ratio leaves the canvas as it is, and the caller lays its smaller picture on it: setting the
  // size waits until the GPU has drawn all it was given, which shows as a pause in the middle of a gesture.
  resize(width: number, height: number, ratio?: number, hold?: boolean): boolean;
  // The width of the picture asked for as a share of the canvas: 1, less while a larger canvas is held.
  readonly share: number;
  // What is still on the GPU; after dispose, what the scenes failed to hand back.
  memory(): GpuMemory;
  // Disposes the given scenes' geometries and materials, then the renderer and its context.
  dispose(...scenes: Object3D[]): void;
}

// Null when the browser gives no WebGL context; the engine then draws only its DOM layer. `smooth` asks the canvas to
// smooth edges itself. Leave it out when finished pictures are laid on it whole: it smooths nothing then, takes four
// times the memory, and some drivers let its clearing land after the picture, so the view stays empty until the next paint.
export function createSurface(canvas: HTMLCanvasElement, smooth = true): Surface | null {
  let renderer: WebGLRenderer;
  const internalTextures: WebGLTexture[] = [];
  const internalFramebuffers: WebGLFramebuffer[] = [];
  const hasOwnGetContext = Object.prototype.hasOwnProperty.call(canvas, "getContext");
  const origGetContext = canvas.getContext;
  let hooked = false;
  let restoreGl = (): void => {};
  canvas.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
    const ctx = (origGetContext as (...a: unknown[]) => RenderingContext | null).call(this, type, ...args);
    if (!hooked && ctx && (type === "webgl2" || type === "webgl")) {
      const gl = ctx as WebGLRenderingContext | WebGL2RenderingContext;
      hooked = true;
      const hasOwnTex = Object.prototype.hasOwnProperty.call(gl, "createTexture");
      const hasOwnFb = Object.prototype.hasOwnProperty.call(gl, "createFramebuffer");
      const origCreateTexture = gl.createTexture;
      const origCreateFramebuffer = gl.createFramebuffer;
      gl.createTexture = () => {
        const tex = origCreateTexture.call(gl);
        if (tex) internalTextures.push(tex);
        return tex;
      };
      gl.createFramebuffer = () => {
        const fb = origCreateFramebuffer.call(gl);
        if (fb) internalFramebuffers.push(fb);
        return fb;
      };
      restoreGl = () => {
        if (hasOwnTex) gl.createTexture = origCreateTexture;
        else Reflect.deleteProperty(gl, "createTexture");
        if (hasOwnFb) gl.createFramebuffer = origCreateFramebuffer;
        else Reflect.deleteProperty(gl, "createFramebuffer");
      };
    }
    return ctx;
  } as typeof canvas.getContext;
  try {
    renderer = webglRenderer({ canvas, antialias: smooth && qualityProfile().antialias, alpha: true, stencil: true });
  } catch {
    return null;
  } finally {
    if (hasOwnGetContext) canvas.getContext = origGetContext;
    else Reflect.deleteProperty(canvas, "getContext");
    restoreGl();
  }
  // KTX2 checks these capabilities after its module loads. Discover them before shaders enter the GPU queue.
  if (qualityProfile().tier !== "low") {
    for (const format of ["astc", "etc1", "etc", "s3tc", "pvrtc"]) renderer.extensions.has("WEBGL_compressed_texture_" + format);
    renderer.extensions.has("EXT_texture_compression_bptc");
    renderer.extensions.has("WEBKIT_WEBGL_compressed_texture_pvrtc");
  }
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  if (measuringZoom()) renderer.info.autoReset = false;
  let size = "", canvasRatio = 0, share = 1, released: GpuMemory | null = null;
  const held = (): GpuMemory => ({
    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
    ...(!renderer.info.autoReset && { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
  });
  return {
    renderer,
    get share() { return share; },
    resize(width, height, ratio = renderRatio(), hold = false) {
      if (!width || !height) return false;
      const key = width + "/" + height;
      if (key !== size || (hold ? ratio > canvasRatio : ratio !== canvasRatio)) {
        size = key;
        canvasRatio = ratio;
        renderer.setDrawingBufferSize(width, height, ratio);
      }
      share = ratio / canvasRatio;
      return true;
    },
    memory: () => released ?? held(),
    dispose(...scenes) {
      for (const scene of scenes) disposeTree(scene);
      // Counted before the renderer goes, since tearing it down forgets what was never released.
      released = held();
      renderer.dispose();
      // Three.js WebGLRenderer.dispose() leaves its 4 internal dummy textures and 3 blit framebuffers allocated.
      const gl = renderer.getContext();
      for (const fb of internalFramebuffers) gl.deleteFramebuffer(fb);
      for (const tex of internalTextures) gl.deleteTexture(tex);
      internalFramebuffers.length = 0;
      internalTextures.length = 0;
      gl.finish?.();
      gl.flush?.();
      renderer.forceContextLoss();
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

function disposeTree(root: Object3D): void {
  const materials = new Set<Material>();
  root.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Line)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat()) materials.add(material);
  });
  for (const material of materials) material.dispose();
}

// "#rrggbb" or "#rrggbbaa" as linear RGB plus alpha, the way vertex colours expect them.
export type Rgba = readonly [number, number, number, number];
const scratch = new Color();
export function rgba(hex: string): Rgba {
  const value = parseInt(hex.slice(1, 7), 16), alpha = hex.length === 9 ? parseInt(hex.slice(7, 9), 16) / 255 : 1;
  scratch.setHex(value);
  return [scratch.r, scratch.g, scratch.b, alpha];
}
