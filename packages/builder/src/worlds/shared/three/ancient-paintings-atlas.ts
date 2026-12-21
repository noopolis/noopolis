// Lazy chunk for the compressed mipmapped 24-layer ancient paintings KTX2 2D texture array.
// Loaded on demand only for ancient cities that declare paintings; modern cities and controls never load it.
// Derived asset ancient-paintings.ktx2 is licensed CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/).
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type CompressedArrayTexture, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

export const ANCIENT_PAINTINGS_ATLAS_LICENCE =
  "ancient-paintings.ktx2 derived asset: CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/); " +
  "layer 12 Achilles and Briseis by Sailko, CC BY-SA 3.0 " +
  "(https://commons.wikimedia.org/wiki/File:Achille_costretto_a_cedere_briseide_a_ad_agamennone,_9105,_01.JPG; " +
  "changes: crop, KTX2 layer 12)";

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
