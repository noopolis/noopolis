// Lazy chunk, so neither the atlas nor the transcoder holds up a view without trees.
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { dropLevels } from "./card-pictures.ts";

export const loadTreeAtlas = (renderer: WebGLRenderer) => load(renderer, new URL("./trees/crowns.ktx2", import.meta.url).href);

/** The twigs and barks of the grown trees. Bark repeats. */
export async function loadFoliage(renderer: WebGLRenderer) {
  const texture = await load(renderer, new URL("./trees/grown/foliage.ktx2", import.meta.url).href);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

async function load(renderer: WebGLRenderer, url: string) {
  const loader = new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
  try {
    const texture = await loader.loadAsync(url);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    return dropLevels(texture);
  } finally { loader.dispose(); }
}
