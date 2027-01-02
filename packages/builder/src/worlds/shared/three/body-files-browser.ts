// The authored model files in the browser (#body-models): the body models (bodies/) and the interior kit
// (interiors/), each file a lazy chunk of its own holding the GLB inline, so the static site downloads a model only
// when what wears it first comes into view, and the offline file carries them all. Node resolves #body-models to
// body-files-node.ts.
// Vite writes the table in at build time; it is read on first use, so a bundle built without Vite (a test harness
// through esbuild) still loads this module, and its bodies keep their stand-ins.
let files: Record<string, () => Promise<string>> | undefined;
const table = (): Record<string, () => Promise<string>> =>
  files ??= import.meta.glob<string>(["./bodies/*.glb", "./interiors/*.glb", "./street-props/*.glb", "./trees/*.glb", "./trees/grown/*.glb", "./vehicles/*.glb",
    "!./vehicles/*-police-*.glb", "!./vehicles/*-ambulance-*.glb"], { query: "?inline", import: "default" });

/** The bytes of a model file by its path under this folder without its extension ("interiors/near"). */
export async function loadModelFile(path: string): Promise<Uint8Array> {
  if (path.startsWith("street-cars/")) return (await import("./street-car-files.ts")).streetCarFile(path);
  if (/^vehicles\/(?:service\/|.*-(?:police|ambulance)-)/.test(path)) {
    return (await import("./vehicle-service-files.ts")).serviceFile(path);
  }
  const load = table()[`./${path}.glb`];
  if (!load) throw new Error("No model file " + path + ".");
  const url = await load(), text = atob(url.slice(url.indexOf(",") + 1)), bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** The bytes of a body model file, `name` without its extension. */
export const loadBodyFile = (name: string): Promise<Uint8Array> => loadModelFile("bodies/" + name);
