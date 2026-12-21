// Keep the large arrays out of a regular view's download. The fallback shader also supplies the bake.
import { CompressedArrayTexture, RepeatWrapping, type WebGLRenderer } from "three";
import { loadPair } from "./basis-surfaces.ts";
import type { DetailedTextures } from "./detailed-textures.ts";

export async function loadDetails(renderer: WebGLRenderer): Promise<DetailedTextures> {
  const [albedo, normal] = await loadPair(renderer, new URL("./albedo.ktx2", import.meta.url).href,
    new URL("./normal.ktx2", import.meta.url).href);
  const dispose = (): void => { albedo.dispose(); normal.dispose(); };
  if (!(albedo instanceof CompressedArrayTexture && normal instanceof CompressedArrayTexture)) {
    dispose();
    throw new Error("Missing detailed texture layers");
  }
  for (const texture of [albedo, normal]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  }
  return { albedo, normal, dispose };
}
