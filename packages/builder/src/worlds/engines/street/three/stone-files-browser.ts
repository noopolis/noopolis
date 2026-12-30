// The carved stones of the Colosseum in the browser (#colosseum-stones): a file of its own beside the page, fetched only
// near the building. The offline page has none beside it: there the stones stay plain. Node resolves this to stone-files-node.ts.
let files: Record<string, string> | undefined;
const table = (): Record<string, string> => {
  if (!files) {
    try { files = import.meta.glob<string>("./stones/colosseum.bin", { query: "?url", import: "default", eager: true }); }
    catch { files = {}; }
  }
  return files;
};

export async function loadColosseumStones(): Promise<Uint8Array | undefined> {
  const url = table()["./stones/colosseum.bin"];
  if (!url || new URL(url, globalThis.location?.href).protocol === "file:") return undefined;
  const response = await fetch(url);
  if (!response.ok) throw new Error("The stones of the Colosseum did not load: " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}
