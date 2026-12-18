// Lazy chunk for the compressed mipmapped 20-layer ancient paintings KTX2 2D texture array.
// Loaded on demand only for ancient cities that declare paintings; modern cities and controls never load it.
// Derived asset ancient-paintings.ktx2 is licensed CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/).
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type CompressedArrayTexture, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { POMPEII_PAINTINGS_ATLAS_LICENCE } from "../../engines/street/layout/pompeii-paintings-credits.ts";

export const ANCIENT_PAINTINGS_ATLAS_LICENCE = POMPEII_PAINTINGS_ATLAS_LICENCE;

export async function loadAncientPaintingsAtlas(renderer: WebGLRenderer): Promise<CompressedArrayTexture> {
  const loader = new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
  try {
    const texture = await loader.loadAsync(new URL("./ancient-paintings.ktx2", import.meta.url).href) as CompressedArrayTexture;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    texture.userData["licence"] = ANCIENT_PAINTINGS_ATLAS_LICENCE;
    texture.needsUpdate = true;
    return texture;
  } finally {
    loader.dispose();
  }
}
