// Lazy chunk, so neither the atlas nor the transcoder holds up a view without trees.
import { LinearFilter, LinearMipmapLinearFilter, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

export async function loadTreeAtlas(renderer: WebGLRenderer) {
  const loader = new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
  try {
    const texture = await loader.loadAsync(new URL("./trees/crowns.ktx2", import.meta.url).href);
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    return texture;
  } finally { loader.dispose(); }
}
