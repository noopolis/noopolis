import {
  Camera, DoubleSide, GLSL3, InstancedBufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Mesh, NearestFilter,
  NoBlending, RawShaderMaterial, Scene, Vector2, Vector4, WebGLRenderTarget, type BufferAttribute, type WebGLRenderer,
} from "three";
import { anchorLod } from "./lod-mask.ts";
import { fresh } from "./scene-renderer-parts.ts";
import { bakeFragment, bakeVertex, cardFragment, cardVertex } from "./impostor-shaders.ts";
import { LANDMARK_STEPS, LANDMARK_TEXELS, STEPS, TEXELS, type Bounds } from "./impostor-view.ts";

export type Baker = Pick<WebGLRenderer, "getRenderTarget" | "setRenderTarget" | "clear" | "render">;

// One bake for a repeated shape. A large unique landmark instead keeps just
// the current high resolution octahedral sample, refreshed on a cell change.
export class Atlas {
  readonly material: RawShaderMaterial;
  private readonly passes = new Map<RawShaderMaterial, RawShaderMaterial>();
  private readonly target: WebGLRenderTarget;
  private readonly cell = new Vector2(-1, -1);
  private readonly sphere: Vector4;
  private ready = false;
  used = 0;

  constructor(bounds: Bounds, landmark: boolean, source: RawShaderMaterial, eyeOrFront: Vector4) {
    const { x, y, z, radius } = bounds;
    this.sphere = new Vector4(x, y, z, radius);
    const side = landmark ? LANDMARK_TEXELS : (STEPS + 1) * TEXELS;
    this.target = new WebGLRenderTarget(side, side, { count: 2, minFilter: NearestFilter, magFilter: NearestFilter });
    this.material = new RawShaderMaterial({
      vertexShader: cardVertex, fragmentShader: cardFragment, glslVersion: GLSL3, defines: { UNSKINNED: 1 },
      side: DoubleSide, blending: NoBlending,
      uniforms: { ...source.uniforms, eyeOrFront: { value: eyeOrFront }, sphere: { value: this.sphere },
        singleView: { value: this.cell }, pigmentMap: { value: this.target.textures[0] }, reliefMap: { value: this.target.textures[1] } },
    });
    anchorLod(this.material);
  }

  // Moving figures can themselves be fading into map markers. Both their
  // depth pass and their equal-depth blend need the same reconstructed depth.
  pass(source: RawShaderMaterial): RawShaderMaterial {
    if (source.colorWrite && source.blending === NoBlending) return this.material;
    let pass = this.passes.get(source);
    if (!pass) {
      pass = new RawShaderMaterial({
        vertexShader: cardVertex, fragmentShader: cardFragment, glslVersion: GLSL3, defines: this.material.defines,
        side: DoubleSide, colorWrite: source.colorWrite, depthFunc: source.depthFunc, depthWrite: source.depthWrite,
        blending: source.blending, blendSrc: source.blendSrc, blendDst: source.blendDst,
        blendSrcAlpha: source.blendSrcAlpha, blendDstAlpha: source.blendDstAlpha,
        uniforms: { ...this.material.uniforms, opacity: source.uniforms["opacity"]! },
      });
      anchorLod(pass);
      this.passes.set(source, pass);
    }
    return pass;
  }

  update(renderer: Baker, vertices: Float32Array, bake: RawShaderMaterial, index: BufferAttribute | null, eye?: Vector4): void {
    if (eye) {
      const x = eye.x - eye.w * this.sphere.x, y = eye.y - eye.w * this.sphere.y, z = eye.z - eye.w * this.sphere.z;
      const half = LANDMARK_STEPS / 2, scale = half / (Math.abs(x) + Math.abs(y) + Math.abs(z));
      const u = Math.round(half + (x + z) * scale), v = Math.round(half + (x - z) * scale);
      if (this.cell.x === u && this.cell.y === v) return;
      this.cell.set(u, v);
    } else if (this.ready) return;
    const geometry = new InstancedBufferGeometry(), model = new InterleavedBuffer(vertices, 6);
    geometry.setAttribute("position", new InterleavedBufferAttribute(model, 3, 0));
    geometry.setAttribute("color", new InterleavedBufferAttribute(model, 3, 3));
    if (index) geometry.setIndex(index.clone());
    geometry.instanceCount = eye ? 1 : (STEPS + 1) ** 2;
    bake.uniforms["singleView"]!.value = this.cell;
    bake.uniforms["sphere"]!.value = this.sphere;
    const scene = new Scene(), previous = renderer.getRenderTarget();
    scene.add(fresh(new Mesh(geometry, bake)));
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, new Camera());
    renderer.setRenderTarget(previous);
    geometry.dispose();
    this.ready = true;
  }

  dispose(): void {
    for (const pass of this.passes.values()) pass.dispose();
    this.material.dispose();
    this.target.dispose();
  }
}

export const bakeMaterial = (): RawShaderMaterial => new RawShaderMaterial({
  vertexShader: bakeVertex, fragmentShader: bakeFragment, glslVersion: GLSL3,
  uniforms: { singleView: { value: null }, sphere: { value: null } }, side: DoubleSide, blending: NoBlending,
});
