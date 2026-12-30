// Keep the emergency fleet index out of the initial city download. Only the
// requested body is fetched, including for the two original fleet levels.
const files = import.meta.glob<string>([
  "./vehicles/*-police-*.glb", "./vehicles/*-ambulance-*.glb", "./vehicles/service/*.glb",
], { query: "?url", import: "default", eager: true });

export async function serviceFile(path: string): Promise<Uint8Array> {
  const url = files[`./${path}.glb`];
  if (!url) throw new Error("No service vehicle " + path + ".");
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status}).`);
  return new Uint8Array(await response.arrayBuffer());
}
