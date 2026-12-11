// A paged city's files in the browser (docs/cities.md, "Paged cities"): its overview and each page fetched as a lazy
// JSON asset when first asked for, or read from the offline file's inert JSON elements (`<id>.overview`,
// `<id>.page.<column>-<row>`), and parsed a slice at a time on the page's main thread.
import type { CityOverviewFile } from "./city-overview-format.ts";
import { parseJsonSliced } from "./city-map-json.ts";
import type { CityMapFiles } from "./city-map-settled.ts";

interface OfflineCityHost { __noopolisCityMap?: (id: string) => string | null }

// Even a ?url import is a request on the dev server. Keep each page lazy in the app and its workers.
type Asset = () => Promise<string>;
const urls = (found: Record<string, Asset>, pattern: RegExp): Map<string, Asset> =>
  new Map(Object.entries(found).flatMap(([path, url]) => {
    const match = pattern.exec(path);
    return match ? [[match.slice(1).join("."), url] as const] : [];
  }));
let pages: Map<string, Asset> | undefined, overviews: Map<string, Asset> | undefined;
const pageUrls = () => pages ??= urls(import.meta.glob<string>("../../../../../../registry/cities/*/pages/*.json", { query: "?url", import: "default" }),
  /cities\/([^/]+)\/pages\/([^/]+)\.json$/);
const overviewUrls = () => overviews ??= urls(import.meta.glob<string>("../../../../../../registry/cities/*/overview.json", { query: "?url", import: "default" }),
  /cities\/([^/]+)\/overview\.json$/);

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

function load<T>(name: string, findAsset: () => Asset | undefined): Promise<T> {
  const known = pending.get(name);
  if (known) return known as Promise<T>;
  const text = pagedText(name);
  const asset = text === null ? findAsset() : undefined;
  const parse = (body: string): Promise<T> => isMainThread() ? parseJsonSliced<T>(body) : Promise.resolve(JSON.parse(body) as T);
  const loading = (text !== null ? parse(text) : asset
    ? asset().then((url) => fetch(url)).then((response) => {
      if (!response.ok) throw Error("Could not fetch " + name + " (" + response.status + ")");
      return response.text();
    }).then(parse)
    : Promise.reject(Error("No baked " + name + "."))).catch((error: unknown) => {
    throw error instanceof Error ? error : Error(String(error));
  }).finally(() => pending.delete(name));
  pending.set(name, loading);
  return loading;
}

export const loadCityOverviewFile = (id: string): Promise<CityOverviewFile> => load(id + ".overview", () => overviewUrls().get(id));
export const loadCityPageFiles = (id: string, key: string): Promise<CityMapFiles> => load(id + ".page." + key, () => pageUrls().get(id + "." + key));
