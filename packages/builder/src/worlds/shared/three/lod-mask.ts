import { Vector2, Vector4, type Matrix4, type RawShaderMaterial } from "three";

// Keep the complementary 4x4 masks on the same map pixels during a pan. Use the actual
// viewport, including offscreen passes. Perspective has no single translation for all depths.
export function anchorLod(material: RawShaderMaterial, shadow?: Matrix4): void {
  const viewport = new Vector4(), phase = new Vector2();
  material.uniforms["lodOrigin"] = { value: phase };
  material.onBeforeRender = (renderer, _scene, camera) => {
    const m = (shadow ?? camera.projectionMatrix).elements;
    if (m[15] !== 1) { phase.set(0, 0); return; }
    const { z: width, w: height } = renderer.getCurrentViewport(viewport);
    phase.set(Math.round(m[12] * width * .5) & 3, Math.round(m[13] * height * .5) & 3);
  };
}
