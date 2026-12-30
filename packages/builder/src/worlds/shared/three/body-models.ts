// The authored body models (blender/build_bodies.py), loaded on first use: `far` holds every animal's far models and
// each animal's own file its close ones. Asking for a file that is not in yet starts its load and answers undefined,
// so the caller draws its stand-in this frame; once the file is in, `bodyModelsVersion` moves on and the look models
// built from then on use it. Looks only: a model never changes what a body does.
import { loadBodyFile } from "#body-models";
import { clearRetryPause, nextRetryAt, nowMs } from "../../core/index.ts";
import { readGlbSliced, type GlbMesh, type GlbModels } from "./body-glb.ts";

async function readBody(name: string): Promise<GlbModels> {
  if (name !== "people-near") return readGlbSliced(await loadBodyFile(name));
  const [bytes, { MeshoptDecoder }] = await Promise.all([loadBodyFile(name), import("three/examples/jsm/libs/meshopt_decoder.module.js")]);
  await MeshoptDecoder.ready;
  return readGlbSliced(bytes, MeshoptDecoder.decodeGltfBuffer);
}

const loaded = new Map<string, GlbModels>(), asked = new Set<string>(), retryAt = new Map<string, number>();
let version = 0;

/** How many body model files have come in: a look built at an earlier count may be a stand-in. */
export const bodyModelsVersion = (): number => version;

/** A body model file, `name` without its extension, or undefined while it loads (its load started by this call). */
export function bodyModels(name: string): GlbModels | undefined {
  const found = loaded.get(name);
  if (found || asked.has(name) || (retryAt.get(name) ?? 0) > nowMs()) return found;
  asked.add(name);
  readBody(name).then((models) => {
    retryAt.delete(name);
    clearRetryPause("body:" + name);
    loaded.set(name, models);
    version++;
  }, (error: unknown) => {
    asked.delete(name);
    retryAt.set(name, nextRetryAt("body:" + name));
    console.error("Body model " + name + " did not load.", error);
  });
  return undefined;
}

/** A body model file if it has loaded, without starting its load. */
export const loadedBodyModels = (name: string): GlbModels | undefined => loaded.get(name);

/** Loads body model files and waits for them, for code that must draw the authored models at once (tests, stills). */
export async function preloadBodyModels(names: readonly string[]): Promise<void> {
  await Promise.all(names.filter((name) => !loaded.has(name)).map(async (name) => {
    asked.add(name);
    try {
      const models = await readBody(name);
      if (!loaded.has(name)) {
        retryAt.delete(name);
        clearRetryPause("body:" + name);
        loaded.set(name, models);
        version++;
      }
    } catch (error) {
      asked.delete(name);
      throw error;
    }
  }));
}

/** One mesh of a loaded file by name ("standing/near"), or undefined. */
export const bodyMesh = (models: GlbModels | undefined, name: string): GlbMesh | undefined => models?.meshes.get(name);
