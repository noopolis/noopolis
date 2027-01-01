// On-demand street tile loader: strictly gated to the Detailed look (0 bytes requested in Default look).
// Fetches the tiny street.json index when Detailed look opens, then streams individual centimetre-quantized
// 48-unit tiles (cities/<city>/street/<col>_<row>.json) only for tiles near the camera.
import { renderLook } from "../../../core/index.ts";
import {
  decodeStreetIndex, decodeStreetTile, EMPTY_STREET_TILE,
  type CityStreetIndex, type CityStreetIndexFile, type CityStreetTile, type CityStreetTileFile,
} from "./city-map-street.ts";
import { cityAssetUrl } from "./city-page-files-browser.ts";

const CITIES_WITH_STREET = new Set(["amsterdam"]);
const indexes = new Map<string, CityStreetIndex>();
const pendingIndex = new Map<string, Promise<CityStreetIndex | undefined>>();
const loadingIndexes = new Set<string>();
const tileCache = new Map<string, CityStreetTile>();
const pendingTiles = new Map<string, Promise<void>>();

const tileKey = (city: string, col: number, row: number): string => `${city}:${col}_${row}`;

/** True when a city has tiled street data AND Detailed look is active. */
export const streetDataEnabled = (city: string): boolean =>
  renderLook() === "detailed" && CITIES_WITH_STREET.has(city);

/** Loaded street index for `city` when Detailed look is active, else undefined. */
export const streetIndex = (city: string): CityStreetIndex | undefined =>
  streetDataEnabled(city) ? indexes.get(city) : undefined;

export const streetIndexPending = (city: string): boolean =>
  streetDataEnabled(city) && loadingIndexes.has(city);

/** Loaded street placements for detail tile `(col, row)` when Detailed look is active, else undefined. */
export const streetTile = (city: string, col: number, row: number): CityStreetTile | undefined =>
  streetDataEnabled(city) ? tileCache.get(tileKey(city, col, row)) : undefined;

/** The tiles that are in, by city and place, when the city's Detailed look is on. */
export const streetTilesIn = (city: string): Iterable<readonly [string, CityStreetTile]> => streetDataEnabled(city) ? tileCache : [];

/** How many tiles are in: it changes when one arrives. */
export const streetTileCount = (city: string): number => streetDataEnabled(city) ? tileCache.size : 0;

/** Loads the tiny street.json index on demand in Detailed look. Does nothing (0 bytes) in Default look. */
export function loadStreetIndex(city: string): Promise<CityStreetIndex | undefined> {
  if (!streetDataEnabled(city)) return Promise.resolve(undefined);
  const known = indexes.get(city);
  if (known) return Promise.resolve(known);
  const inflight = pendingIndex.get(city);
  if (inflight) return inflight;
  const url = cityAssetUrl(`cities/${city}/street.json`);
  if (!url) return Promise.resolve(undefined);
  loadingIndexes.add(city);
  const job = fetch(url)
    .then(async (res) => {
      if (!res.ok) return undefined;
      const decoded = decodeStreetIndex(await res.json() as CityStreetIndexFile);
      indexes.set(city, decoded);
      return decoded;
    })
    .catch(() => undefined)
    .finally(() => { loadingIndexes.delete(city); });
  pendingIndex.set(city, job);
  return job;
}

/**
 * Ensures the street tile `(col, row)` is fetched on demand when Detailed look is active.
 * Returns `true` while the tile or index is still loading (so MapTiles waits before building that detail tile),
 * and `false` once ready (or immediately in Default look without issuing any network request). Where the index cannot
 * come, as in the offline file, the tile is built without the street's own things until the city is opened again.
 */
export function requestStreetTile(city: string, col: number, row: number): boolean {
  if (!streetDataEnabled(city)) return false;
  const idx = indexes.get(city);
  if (!idx) {
    void loadStreetIndex(city);
    return loadingIndexes.has(city);
  }
  const slot = `${col}_${row}`;
  if (!idx.tiles.has(slot)) return false;
  const key = tileKey(city, col, row);
  if (tileCache.has(key)) return false;
  if (!pendingTiles.has(key)) {
    const url = cityAssetUrl(`cities/${city}/street/${slot}.json`);
    if (!url) {
      tileCache.set(key, EMPTY_STREET_TILE);
      return false;
    }
    const job = fetch(url)
      .then(async (res) => {
        if (!res.ok) {
          tileCache.set(key, EMPTY_STREET_TILE);
          return;
        }
        const raw = await res.json() as CityStreetTileFile;
        tileCache.set(key, decodeStreetTile(raw, idx.origin, idx.tileSize, col, row, idx.unit));
      })
      .catch(() => {
        tileCache.set(key, EMPTY_STREET_TILE);
      })
      .finally(() => {
        pendingTiles.delete(key);
      });
    pendingTiles.set(key, job);
  }
  return true;
}

/** Injects a pre-parsed index in Node tests without network fetches. */
export function provideStreetIndex(city: string, file: CityStreetIndexFile): CityStreetIndex {
  const decoded = decodeStreetIndex(file);
  indexes.set(city, decoded);
  return decoded;
}

/** Injects a pre-parsed tile in Node tests without network fetches. */
export function provideStreetTile(city: string, col: number, row: number, file: CityStreetTileFile): CityStreetTile {
  const idx = indexes.get(city);
  if (!idx) throw new Error(`provideStreetTile called before provideStreetIndex for ${city}`);
  const decoded = decodeStreetTile(file, idx.origin, idx.tileSize, col, row, idx.unit);
  tileCache.set(tileKey(city, col, row), decoded);
  return decoded;
}

/** Drops cached street index and tiles for every city other than `keepCity`. */
export function releaseStreetTiles(keepCity?: string): void {
  for (const key of [...indexes.keys()]) if (key !== keepCity) indexes.delete(key);
  for (const key of [...pendingIndex.keys()]) if (key !== keepCity) pendingIndex.delete(key);
  const prefix = keepCity ? keepCity + ":" : "";
  for (const key of [...tileCache.keys()]) if (!prefix || !key.startsWith(prefix)) tileCache.delete(key);
  for (const key of [...pendingTiles.keys()]) if (!prefix || !key.startsWith(prefix)) pendingTiles.delete(key);
}

/** Clears cached street index and tiles (used by tests). */
export function resetStreetTiles(): void {
  indexes.clear();
  pendingIndex.clear();
  loadingIndexes.clear();
  tileCache.clear();
  pendingTiles.clear();
}
