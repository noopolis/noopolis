// The baked Amsterdam map in Node (the CLI, the folder server and tests): read at once. Browsers resolve
// #amsterdam-map to amsterdam-map-browser.ts, which downloads it in a chunk of its own on first use.
import file from "./amsterdam-map.json" with { type: "json" };
import type { AmsterdamMapFile } from "./amsterdam-map-format.ts";

const map = file as AmsterdamMapFile;
export const amsterdamMapFile = (): AmsterdamMapFile | undefined => map;
export const loadAmsterdamMapFile = (): Promise<AmsterdamMapFile> => Promise.resolve(map);
