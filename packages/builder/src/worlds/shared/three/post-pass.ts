// One screen-filling triangle drawn with a raw shader into a target or the canvas: the plumbing every screen pass
// shares (pixel, cel shading), so each pass holds only its shaders and targets.
import {
  BufferGeometry, Float32BufferAttribute, GLSL3, Mesh, NoBlending, OrthographicCamera, RawShaderMaterial, Scene,
  type WebGLRenderer, type WebGLRenderTarget,
} from "three";
import { POST_VERTEX_SHADER } from "./detailed-post-shaders.ts";

/** A screen pass material: no depth test or write and no blending unless `extra` says otherwise. */
export function screenMaterial(
  fragmentShader: string,
  uniforms: Record<string, { value: unknown }>,
  extra: Partial<Pick<RawShaderMaterial, "depthTest" | "depthWrite" | "depthFunc" | "defines">> = {},
): RawShaderMaterial {
  return new RawShaderMaterial({
    vertexShader: POST_VERTEX_SHADER, fragmentShader, glslVersion: GLSL3, uniforms,
    depthTest: false, depthWrite: false, blending: NoBlending, transparent: false, ...extra,
  });
}

export class ScreenPass {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly geometry = new BufferGeometry();
  private readonly mesh: Mesh;
  private readonly renderer: WebGLRenderer;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.geometry.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mesh = new Mesh(this.geometry);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  /** Draws `material` over all of `target` (the canvas when null), clearing it first when `clear` is set. */
  draw(material: RawShaderMaterial, target: WebGLRenderTarget | null, clear = false): void {
    this.mesh.material = material;
    this.renderer.setRenderTarget(target);
    if (clear) this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.clear();
    this.geometry.dispose();
  }
}
