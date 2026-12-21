// The two small static maps use one Basis worker, started only when a 3D view warms its shaders.
// The authored radiance levels are roughness convolutions. Never regenerate them as box-filtered mips.
import { LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type Texture, type WebGLRenderer } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

export async function loadSurfaces(renderer: WebGLRenderer): Promise<readonly [Texture, Texture]> {
  const [atlas, radiance] = await loadPair(renderer, new URL("./surface.ktx2", import.meta.url).href,
    new URL("./radiance.ktx2", import.meta.url).href);
  atlas.minFilter = atlas.magFilter = radiance.magFilter = LinearFilter;
  radiance.minFilter = LinearMipmapLinearFilter;
  radiance.wrapS = RepeatWrapping;
  return [atlas, radiance];
}

export async function loadPair(renderer: WebGLRenderer, a: string, b: string): Promise<readonly [Texture, Texture]> {
  const loader = new KTX2Loader().setWorkerLimit(1).detectSupport(renderer);
  try {
    const first = await loader.loadAsync(a);
    try { return [first, await loader.loadAsync(b)]; }
    catch (error) {
      first.dispose();
      throw error;
    }
  } finally { loader.dispose(); }
}
