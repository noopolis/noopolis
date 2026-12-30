// The carved stones of the Colosseum in the browser (#colosseum-stones): a file of its own beside the page, fetched only
// near the building. The offline page has none beside it: there the stones stay plain. Node resolves this to stone-files-node.ts.
import url from "./stones/colosseum.bin?url";

export async function loadColosseumStones(): Promise<Uint8Array | undefined> {
  if (new URL(url, globalThis.location?.href).protocol === "file:") return undefined;
  const response = await fetch(url);
  if (!response.ok) throw new Error("The stones of the Colosseum did not load: " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}
