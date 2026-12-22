// A paged city's files in the browser (docs/cities.md, "Paged cities"): its overview and each page fetched as a lazy
// JSON asset when first asked for, or read from the offline file's inert JSON elements (`<id>.overview`,
// `<id>.page.<column>-<row>`), and parsed a slice at a time on the page's main thread.
import type { CityOverviewFile } from "./city-overview-format.ts";
import { parseJsonSliced } from "./city-map-json.ts";
import type { RealRoofsFile } from "./city-map-roof-parts.ts";
import type { CityMapFiles } from "./city-map-settled.ts";

interface OfflineCityHost { __noopolisCityMap?: (id: string) => string | null }

// Paged city files are served from /cities/<id>/ in dev and copied to <dist>/cities/<id>/ by vite-city-maps.ts,
// keeping hundreds of page JSON assets out of Rollup's chunk graph in both the app and its workers.
const CITY_ID = /^[a-z0-9-]+$/, PAGE_KEY = /^[0-9]+-[0-9]+$/;

export function cityAssetUrl(relative: string): string | null {
  if ((import.meta as { env?: { DEV?: boolean } }).env?.DEV) return "/" + relative;
  if (import.meta.url.startsWith("blob:")) return null;
  return new URL("../" + relative, import.meta.url).href;
}

const isMainThread = (): boolean => !("importScripts" in globalThis) && "addEventListener" in globalThis;
// Loads in flight, shared by whoever asks meanwhile; a loaded page is the caller's to keep or let go.
const given = new Map<string, string>(), pending = new Map<string, Promise<unknown>>();

/** Hands a worker a paged city's file texts the page read from the offline file, by their names. */
export function providePagedText(name: string, text: string): void {
  given.set(name, text);
}

/** The offline file's text of a paged city's file, by its name, or null outside it. */
export const pagedText = (name: string): string | null =>
  given.get(name) ?? (globalThis as OfflineCityHost).__noopolisCityMap?.(name) ?? null;

function load<T>(name: string, relative: string | null): Promise<T> {
  const known = pending.get(name);
  if (known) return known as Promise<T>;
  const text = pagedText(name);
  const url = text === null && relative ? cityAssetUrl(relative) : null;
  const parse = (body: string): Promise<T> => isMainThread() ? parseJsonSliced<T>(body) : Promise.resolve(JSON.parse(body) as T);
  const loading = (text !== null ? parse(text) : url
    ? fetch(url).then((response) => {
      if (!response.ok) throw Error("Could not fetch " + name + " (" + response.status + ")");
      return response.text();
    }).then(parse)
    : Promise.reject(Error("No baked " + name + "."))).catch((error: unknown) => {
    throw error instanceof Error ? error : Error(String(error));
  }).finally(() => pending.delete(name));
  pending.set(name, loading);
  return loading;
}

export const loadCityOverviewFile = (id: string): Promise<CityOverviewFile> =>
  load(id + ".overview", CITY_ID.test(id) ? "cities/" + id + "/overview.json" : null);
/** A city's surveyed roof faces (city-map-real-roofs.ts). */
export const loadCityRoofFaces = (id: string): Promise<RealRoofsFile> =>
  load(id + ".roof-faces", CITY_ID.test(id) ? "cities/" + id + "/roof-faces.json" : null);
export const loadCityPageFiles = (id: string, key: string): Promise<CityMapFiles> =>
  load(id + ".page." + key, CITY_ID.test(id) && PAGE_KEY.test(key) ? "cities/" + id + "/pages/" + key + ".json" : null);
