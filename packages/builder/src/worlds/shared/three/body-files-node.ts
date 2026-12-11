// The authored model files in Node (the CLI, the folder server and tests): read from this folder when first asked for.
// Browsers resolve #body-models to body-files-browser.ts.
import { readFile } from "node:fs/promises";

/** The bytes of a model file by its path under this folder without its extension ("interiors/near"). */
export const loadModelFile = async (path: string): Promise<Uint8Array> =>
  new Uint8Array(await readFile(new URL(`./${path}.glb`, import.meta.url)));

/** The bytes of a body model file, `name` without its extension. */
export const loadBodyFile = (name: string): Promise<Uint8Array> => loadModelFile("bodies/" + name);
