// A species file is requested only at street distance. The field includes this
// revision in its cache key so even a stationary camera replaces its stand-ins.
import { loadModelFile } from "#body-models";
import { readGlb, type GlbMesh } from "./body-glb.ts";

const files = new Map<string, ReadonlyMap<string, GlbMesh>>();
const requests = new Map<string, Promise<void>>();
let pending = 0;
export const treeAssetsPending = (): boolean => pending > 0;
export const treeAssetVersion = (): number => files.size;

export function loadTreeAsset(kind: string): Promise<void> {
  let request = requests.get(kind);
  if (!request) {
    pending++;
    request = loadModelFile("trees/" + kind).then((bytes) => {
      files.set(kind, readGlb(bytes).meshes);
    }).finally(() => { pending--; });
    requests.set(kind, request);
  }
  return request;
}

export function treeAsset(kind: string, variant: number): GlbMesh | undefined {
  if (!requests.has(kind)) void loadTreeAsset(kind).catch((error: unknown) => console.error("Tree model failed to load", kind, error));
  return files.get(kind)?.get(String(variant));
}
