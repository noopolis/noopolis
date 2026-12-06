// The baked city maps in the browser: each a lazy chunk, fetched the first time a world on that city is laid out,
// so the shell and every other world never wait on it.
import type { CityMapFiles } from "./city-map-settled.ts";

const loaders: Readonly<Record<string, () => Promise<CityMapFiles>>> = {
  amsterdam: () => import("./city-map-files-amsterdam.ts").then((module) => module.files),
  florence: () => import("./city-map-files-florence.ts").then((module) => module.files),
  paris: () => import("./city-map-files-paris.ts").then((module) => module.files),
  berlin: () => import("./city-map-files-berlin.ts").then((module) => module.files),
  tokyo: () => import("./city-map-files-tokyo.ts").then((module) => module.files),
};

const loaded = new Map<string, CityMapFiles>(), pending = new Map<string, Promise<CityMapFiles>>();

export const cityMapFiles = (id: string): CityMapFiles | undefined => loaded.get(id);
export function loadCityMapFiles(id: string): Promise<CityMapFiles> {
  const known = pending.get(id);
  if (known) return known;
  const loader = loaders[id];
  if (!loader) return Promise.reject(Error("No baked map for " + id + "."));
  const loading = loader().then((files) => { loaded.set(id, files); return files; }, (error: unknown) => {
    pending.delete(id);
    throw error;
  });
  pending.set(id, loading);
  return loading;
}
