// Small pieces the scene renderer shares: the night light texture and objects drawn exactly as placed.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, type Camera, type Object3D, type Scene, type WebGLRenderer } from "three";
import type { LightMap } from "./map-tiles.ts";

// Texels of the night light uploaded a frame (about 1 MB).
export const LIGHT_BAND = 1 << 18;

export function lightTexture({ data, width, height }: LightMap): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.unpackAlignment = 4;
  return texture;
}
export function fresh<T extends Object3D>(object: T): T {
  object.frustumCulled = false;
  object.matrixAutoUpdate = false;
  return object;
}

export function scissored(renderer: WebGLRenderer, camera: Camera, probe: Scene): void {
  const scissor = renderer.getScissorTest();
  renderer.setScissorTest(true);
  renderer.setScissor(0, 0, 0, 0);
  renderer.render(probe, camera);
  renderer.setScissorTest(scissor);
}
