// A species file is requested only at street distance. The field includes this
// revision in its cache key so even a stationary camera replaces its stand-ins.
import { loadModelFile } from "#body-models";
import { clearRetryPause, nextRetryAt, nowMs } from "../../core/index.ts";
import { readGlbSliced, type GlbMesh } from "./body-glb.ts";

const files = new Map<string, ReadonlyMap<string, GlbMesh>>();
const requests = new Map<string, Promise<void>>();
const retryAt = new Map<string, number>();
const loadedListeners = new Set<() => void>();
let pending = 0;
export const treeAssetsPending = (): boolean => pending > 0;
export const treeAssetVersion = (): number => files.size;
export function onTreeAssetLoaded(listener: () => void): () => void {
  loadedListeners.add(listener);
  return () => { loadedListeners.delete(listener); };
}

export function trackTreeLoad<T>(job: Promise<T>): Promise<T> {
  pending++;
  return job.finally(() => {
    pending--;
    for (const listener of loadedListeners) listener();
  });
}

export function loadTreeAsset(kind: string): Promise<void> {
  let request = requests.get(kind);
  if (!request) {
    request = trackTreeLoad(Promise.all([loadModelFile("trees/" + kind), import("three/examples/jsm/libs/meshopt_decoder.module.js")]).then(async ([bytes, { MeshoptDecoder }]) => {
      await MeshoptDecoder.ready;
      retryAt.delete(kind);
      clearRetryPause("tree:" + kind);
      files.set(kind, (await readGlbSliced(bytes, MeshoptDecoder.decodeGltfBuffer)).meshes);
    }).catch((error: unknown) => {
      requests.delete(kind);
      retryAt.set(kind, nextRetryAt("tree:" + kind));
      throw error;
    }));
    requests.set(kind, request);
  }
  return request;
}

export function treeAsset(kind: string, variant: number): GlbMesh | undefined {
  if (!requests.has(kind) && (retryAt.get(kind) ?? 0) <= nowMs()) void loadTreeAsset(kind).catch((error: unknown) => console.error("Tree model failed to load", kind, error));
  return files.get(kind)?.get(String(variant));
}
