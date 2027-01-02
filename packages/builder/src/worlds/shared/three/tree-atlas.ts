// Lazy chunk, so neither the atlas nor the transcoder holds up a view without trees.
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type CompressedTexture, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { preferredTreeUrl, takeTreeAtlasInput, treeAtlasUrl } from "./tree-atlas-input.ts";
import { dropLevels } from "./card-pictures.ts";

export const loadTreeAtlas = (renderer: WebGLRenderer) => load(renderer, treeAtlasUrl(), true);

/** The twigs and barks of the grown trees. Bark repeats. */
export async function loadFoliage(renderer: WebGLRenderer) {
  const texture = await load(renderer, new URL("./trees/grown/foliage.ktx2", import.meta.url).href);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

async function load(renderer: WebGLRenderer, url: string, crowns = false) {
  const loader = new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
  try {
    const preferred = preferredTreeUrl(url);
    const input = crowns ? takeTreeAtlasInput(preferred) : undefined;
    const decode = async () => {
      const buffer = await input;
      return buffer ? new Promise<CompressedTexture>((resolve, reject) => {
        loader.parse(buffer, resolve, reject);
      }) : loader.loadAsync(preferred);
    };
    const texture = preferred === url ? await decode() : await decode().catch(() => loader.loadAsync(url));
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    return dropLevels(texture);
  } finally { loader.dispose(); }
}
