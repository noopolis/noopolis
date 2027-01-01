// Lazy chunk, so neither the atlas nor the transcoder holds up a view without trees.
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { qualityChoice } from "../../core/index.ts";
import { automaticPhone } from "./quality.ts";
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
    // Only the static build has a smaller sibling. The offline page carries the full atlas as a data URL.
    const small = url.endsWith(".ktx2") && import.meta.env?.PROD && automaticPhone() &&
      globalThis.navigator.maxTouchPoints > 0 && qualityChoice() === "auto";
    const texture = await (small
      ? loader.loadAsync(url.replace(/\.ktx2$/, ".small.ktx2")).catch(() => loader.loadAsync(url))
      : loader.loadAsync(url));
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    return dropLevels(texture);
  } finally { loader.dispose(); }
}
