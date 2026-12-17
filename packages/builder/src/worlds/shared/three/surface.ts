// One WebGL renderer on an engine's canvas: sized to the pane at the device pixel ratio (at most 2),
// transparent so the pane's sky shows through, and torn down so no GPU resource outlives the view.
import { Color, Line, Mesh, WebGLRenderer, type Material, type Object3D } from "three";
import { qualityProfile, renderRatio } from "./quality.ts";

export interface GpuMemory { geometries: number; textures: number }

export interface Surface {
  readonly renderer: WebGLRenderer;
  // Matches the drawing buffer to the canvas size in CSS pixels at a pixel ratio (by default the device's, capped
  // by the display tier and scaled by dynamic resolution); false when there is nothing to draw on.
  resize(width: number, height: number, ratio?: number): boolean;
  // What is still on the GPU; after dispose, what the scenes failed to hand back.
  memory(): GpuMemory;
  // Disposes the given scenes' geometries and materials, then the renderer and its context.
  dispose(...scenes: Object3D[]): void;
}

// Null when the browser gives no WebGL context; the engine then draws only its DOM layer.
export function createSurface(canvas: HTMLCanvasElement): Surface | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: qualityProfile().antialias, alpha: true, stencil: true });
  } catch {
    return null;
  }
  // KTX2 checks these capabilities after its module loads. Discover them before shaders enter the GPU queue.
  if (qualityProfile().tier !== "low") {
    for (const format of ["astc", "etc1", "etc", "s3tc", "pvrtc"]) renderer.extensions.has("WEBGL_compressed_texture_" + format);
    renderer.extensions.has("EXT_texture_compression_bptc");
    renderer.extensions.has("WEBKIT_WEBGL_compressed_texture_pvrtc");
  }
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  let size = "", released: GpuMemory | null = null;
  const held = (): GpuMemory => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures });
  return {
    renderer,
    resize(width, height, ratio = renderRatio()) {
      if (!width || !height) return false;
      const key = width + "/" + height + "/" + ratio;
      if (key !== size) {
        size = key;
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
      }
      return true;
    },
    memory: () => released ?? held(),
    dispose(...scenes) {
      for (const scene of scenes) disposeTree(scene);
      // Counted before the renderer goes, since tearing it down forgets what was never released.
      released = held();
      renderer.dispose();
      renderer.forceContextLoss();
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
