// The body model files in the browser (#body-models): each a lazy chunk of its own holding the GLB inline, so the
// static site downloads a model only when a body that wears it first comes into view, and the offline file carries
// them all. Node resolves #body-models to body-files-node.ts.
// Vite writes the table in at build time; it is read on first use, so a bundle built without Vite (a test harness
// through esbuild) still loads this module, and its bodies keep their stand-ins.
let files: Record<string, () => Promise<string>> | undefined;
const table = (): Record<string, () => Promise<string>> =>
  files ??= import.meta.glob<string>("./bodies/*.glb", { query: "?inline", import: "default" });

/** The bytes of a body model file, `name` without its extension. */
export async function loadBodyFile(name: string): Promise<Uint8Array> {
  const load = table()[`./bodies/${name}.glb`];
  if (!load) throw new Error("No body model " + name + ".");
  const url = await load(), text = atob(url.slice(url.indexOf(",") + 1)), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}
