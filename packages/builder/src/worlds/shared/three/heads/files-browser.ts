// The head files in the browser (#real-heads): asked for only when somebody at home is near.
// Each file is named: another file in the folder must never become a part of a build.
const files = import.meta.glob<string>(["./files/{man-b,woman-a}-{middle,near}.bin", "./files/jumper-{beige,white}-{home,home-small}.bin"], { query: "?url", import: "default", eager: true });

/** The bytes of a head, or undefined where the page has no files beside it. */
export async function loadHeadFile(name: string, signal?: AbortSignal): Promise<Uint8Array | undefined> {
  const url = files[`./files/${name}.bin`];
  if (!url || new URL(url, globalThis.location?.href).protocol === "file:") return undefined;
  const response = await fetch(url, signal ? { signal } : {});
  if (!response.ok) throw new Error("Head file " + name + " did not load: " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}
