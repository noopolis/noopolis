// A species file is requested only at street distance. The field includes this
// revision in its cache key so even a stationary camera replaces its stand-ins.
import { loadModelFile } from "#body-models";
import { readGlbSliced, type GlbMesh } from "./body-glb.ts";

const files = new Map<string, ReadonlyMap<string, GlbMesh>>();
const requests = new Map<string, Promise<void>>();
let pending = 0;
export const treeAssetsPending = (): boolean => pending > 0;
export const treeAssetVersion = (): number => files.size;

export function loadTreeAsset(kind: string): Promise<void> {
  let request = requests.get(kind);
  if (!request) {
    pending++;
    request = Promise.all([loadModelFile("trees/" + kind), import("three/examples/jsm/libs/meshopt_decoder.module.js")]).then(async ([bytes, { MeshoptDecoder }]) => {
      await MeshoptDecoder.ready;
      files.set(kind, (await readGlbSliced(bytes, MeshoptDecoder.decodeGltfBuffer)).meshes);
    }).finally(() => { pending--; });
    requests.set(kind, request);
  }
  return request;
}

export function treeAsset(kind: string, variant: number): GlbMesh | undefined {
  if (!requests.has(kind)) void loadTreeAsset(kind).catch((error: unknown) => console.error("Tree model failed to load", kind, error));
  return files.get(kind)?.get(String(variant));
}
