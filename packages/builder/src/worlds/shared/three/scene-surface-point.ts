// Debug clicks only. Replay the last frame's draw list through a one-pixel camera so tiled meshes whose CPU
// arrays were released, animated bodies and shader cutouts all contribute their actual visible depth.
import {
  Camera, DepthStencilFormat, DepthTexture, Mesh, PlaneGeometry, Scene, ShaderMaterial, UnsignedInt248Type,
  Vector3, WebGLRenderTarget, type Object3D, type WebGLRenderer,
} from "three";
import type { AxisView, Vec3 } from "./axis-camera.ts";

export function sceneSurfacePoint(renderer: WebGLRenderer, source: Camera, objects: Object3D[], view: AxisView, x: number, y: number): Vec3 | null {
  const { w, h } = view;
  const camera = new Camera();
  // Crop the projection to the click, preserving clip z and w for both parallel and perspective views.
  camera.projectionMatrix.set(w, 0, 0, w - 2 * x, 0, h, 0, 2 * y - h, 0, 0, 1, 0, 0, 0, 0, 1).multiply(source.projectionMatrix);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const scene = new Scene();
  scene.children = objects;
  const depth = new DepthTexture(1, 1, UnsignedInt248Type);
  depth.format = DepthStencilFormat;
  const surface = new WebGLRenderTarget(1, 1, { stencilBuffer: true, depthTexture: depth });
  // WebGL reads colour pixels only. Copy the depth texture's 24 bits into RGB.
  const pixel = new WebGLRenderTarget(1, 1, { depthBuffer: false });
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { surfaceDepth: { value: depth } },
    vertexShader: "void main() { gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `
      uniform highp sampler2D surfaceDepth;
      void main() {
        uint z = uint(round(texelFetch(surfaceDepth, ivec2(0), 0).r * 16777215.));
        gl_FragColor = vec4(vec3(uvec3(z >> 16, z >> 8, z) & 255u) / 255., 1.);
      }`,
  }));
  quad.frustumCulled = false;
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(surface);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(pixel);
    renderer.render(quad, camera);
    const bytes = new Uint8Array(4);
    renderer.readRenderTargetPixels(pixel, 0, 0, 1, 1, bytes);
    const z = (bytes[0]! * 65536 + bytes[1]! * 256 + bytes[2]!) / 16777215;
    if (z === 1) return null;
    return new Vector3(0, 0, 2 * z - 1).applyMatrix4(camera.projectionMatrixInverse).toArray();
  } finally {
    renderer.setRenderTarget(previous);
    depth.dispose();
    surface.dispose();
    pixel.dispose();
    quad.geometry.dispose();
    quad.material.dispose();
  }
}
