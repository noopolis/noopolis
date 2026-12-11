// The body model files in Node (the CLI, the folder server and tests): read from the bodies folder when first asked for.
// Browsers resolve #body-models to body-files-browser.ts.
import { readFile } from "node:fs/promises";

/** The bytes of a body model file, `name` without its extension. */
export const loadBodyFile = async (name: string): Promise<Uint8Array> =>
  new Uint8Array(await readFile(new URL(`./bodies/${name}.glb`, import.meta.url)));
