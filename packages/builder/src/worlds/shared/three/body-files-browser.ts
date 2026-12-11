// The body model files in the browser (#body-models): each a lazy chunk of its own holding the GLB inline, so the
// static site downloads a model only when a body that wears it first comes into view, and the offline file carries
// them all. Node resolves #body-models to body-files-node.ts.
const files = import.meta.glob<string>("./bodies/*.glb", { query: "?inline", import: "default" });

/** The bytes of a body model file, `name` without its extension. */
export async function loadBodyFile(name: string): Promise<Uint8Array> {
  const load = files[`./bodies/${name}.glb`];
  if (!load) throw new Error("No body model " + name + ".");
  const url = await load(), text = atob(url.slice(url.indexOf(",") + 1)), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}
