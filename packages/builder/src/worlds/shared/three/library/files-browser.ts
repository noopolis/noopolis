// The people files in the browser (#library-people): assets of their own beside the page, fetched only in the Detailed
// look of a city that wears them. The offline file has none beside it: there everybody keeps their own look.
// Node resolves #library-people to files-node.ts.
let files: Record<string, string> | undefined;
const table = (): Record<string, string> =>
  files ??= import.meta.glob<string>("./files/*.bin", { query: "?url", import: "default", eager: true });

/** The bytes of a people file, or undefined where the page has no files beside it. */
export async function loadPeopleFile(name: string): Promise<Uint8Array | undefined> {
  const url = table()[`./files/${name}.bin`];
  if (!url) throw new Error("No people file " + name + ".");
  if (new URL(url, globalThis.location?.href).protocol === "file:") return undefined;
  const response = await fetch(url);
  if (!response.ok) throw new Error("People file " + name + " did not load: " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}
