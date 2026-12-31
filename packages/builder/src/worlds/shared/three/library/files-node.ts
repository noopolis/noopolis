// The people files in Node (tests, the CLI). Browsers resolve #library-people to files-browser.ts.
import { readFile } from "node:fs/promises";

const file = (name: string): URL => new URL(`./files/${name}.bin`, import.meta.url);

/** The bytes of a people file. */
export const loadPeopleFile = async (name: string): Promise<Uint8Array | undefined> => new Uint8Array(await readFile(file(name)));
