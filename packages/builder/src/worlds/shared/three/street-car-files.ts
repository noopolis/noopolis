// Only the URLs belong in the module cache. The browser can release a fetched body when it leaves the street.
const files = import.meta.glob<string>("./street-cars/*.glb", { query: "?url", import: "default", eager: true });

export async function streetCarFile(path: string): Promise<Uint8Array> {
  const url = files[`./${path}.glb`];
  if (!url) throw new Error("No street vehicle " + path + ".");
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}
