// Landmark GLB files in the browser (#landmark-models): each authored landmark model (landmarks/*.glb)
// is emitted as a hashed static asset fetched lazily only when the camera approaches that landmark.
// Worlds without authored landmark GLBs pay zero bytes; the offline file gracefully falls back to CitySolids.
// Node resolves #landmark-models to landmark-files-node.ts.
let files: Record<string, string> | undefined;
const table = (): Record<string, string> =>
  files ??= import.meta.glob<string>("./landmarks/*.glb", { query: "?url", import: "default", eager: true });

/** Relative asset path for a landmark model id, e.g. "paris-bir-hakeim-near" -> "./landmarks/paris-bir-hakeim-near.glb". */
export const landmarkPath = (id: string): string => "./landmarks/" + id + ".glb";

/** Whether the build includes this landmark model id. */
export const hasLandmarkFile = (id: string): boolean => landmarkPath(id) in table();

/** Fetches a landmark GLB's bytes by id, or undefined on file:// offline bundles. */
export async function loadLandmarkFile(id: string): Promise<Uint8Array | undefined> {
  const url = table()[landmarkPath(id)];
  if (!url) return undefined;
  if (new URL(url, globalThis.location?.href).protocol === "file:") return undefined;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Landmark " + id + " did not load: " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}
