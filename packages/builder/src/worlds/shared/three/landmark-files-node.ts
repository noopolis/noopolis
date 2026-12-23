// Landmark GLB files in Node (tests, CLI): read from landmarks/ beside this file when requested.
// Browsers resolve #landmark-models to landmark-files-browser.ts.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

/** Relative asset path for a landmark model id. */
export const landmarkPath = (id: string): string => "./landmarks/" + id + ".glb";

/** Whether the landmark GLB exists on disk. */
export const hasLandmarkFile = (id: string): boolean => existsSync(new URL(landmarkPath(id), import.meta.url));

/** Reads a landmark GLB's bytes from disk, or undefined when absent. */
export async function loadLandmarkFile(id: string): Promise<Uint8Array | undefined> {
  const url = new URL(landmarkPath(id), import.meta.url);
  if (!existsSync(url)) return undefined;
  return new Uint8Array(await readFile(url));
}
