// Fetches a city's surveyed streets (city-map-survey.ts) as its detail tiles come near: the index once, then each
// tile's file when the tile is first wanted. Only the detailed look asks, so the other looks request nothing. The
// tiles used last are kept, and with them where walkers and trams draw (city-survey-shift.ts).
import {
  decodeSurveyIndex, decodeSurveyTile, EMPTY_SURVEY_TILE, FAR, FAR_TILES,
  type CitySurveyIndex, type CitySurveyIndexFile, type CitySurveyTile, type CitySurveyTileFile,
} from "./city-map-survey.ts";
import { shiftIn, type ShiftField } from "./city-survey-shift.ts";
import { cityAssetUrl } from "./city-page-files-browser.ts";

/** A tile that is in: when it came, when it was last used, and whether the view drew it. */
interface Kept { tile: CitySurveyTile; since: number; used: number; drawn: boolean }
/** How many tiles stay, how long an unused one does, and how long a shift takes to come in (ms). */
const KEEP = 140, IDLE = 20_000, EASE = 1200;
const indexes = new Map<string, CitySurveyIndex | null>(), tiles = new Map<string, Kept>(), loading = new Set<string>();
const tileName = (column: number, row: number, far = false): string => (far ? FAR : "") + column + "_" + row;
const tileKey = (city: string, column: number, row: number, far = false): string => city + ":" + tileName(column, row, far);
const decode = (file: CitySurveyTileFile, index: CitySurveyIndex, column: number, row: number, far = false): CitySurveyTile =>
  decodeSurveyTile(file, far ? { ...index, tileSize: index.tileSize * FAR_TILES } : index, column, row);

async function read<T>(relative: string): Promise<T | undefined> {
  const url = cityAssetUrl(relative);
  if (!url) return undefined;
  const response = await fetch(url);
  return response.ok ? await response.json() as T : undefined;
}

let changes = 0;
const keep = (key: string, tile: CitySurveyTile): void => {
  const now = performance.now();
  if (tiles.size >= KEEP) for (const [old, { used }] of tiles) if (now - used > IDLE) tiles.delete(old);
  tiles.set(key, { tile, since: now, used: now, drawn: false });
  changes++;
};

// Runs one load at a time per key; one that fails twice leaves the tile as the map alone draws it.
function start(key: string, load: () => Promise<void>, failed: () => void): void {
  if (loading.has(key)) return;
  loading.add(key);
  void load().catch(load).catch(failed).finally(() => loading.delete(key));
}

/** Asks for a tile's survey, or a far tile's: true while its file (or the city's index) is still on its way. */
export function requestSurveyTile(city: string, column: number, row: number, far = false): boolean {
  const index = indexes.get(city);
  if (index === undefined) {
    start(city, async () => {
      const file = await read<CitySurveyIndexFile>("cities/" + city + "/street.json");
      indexes.set(city, file ? decodeSurveyIndex(file) : null);
    }, () => indexes.set(city, null));
    return true;
  }
  const key = tileKey(city, column, row, far), name = tileName(column, row, far);
  if (!index?.tiles.has(name) || tiles.has(key)) return false;
  start(key, async () => {
    const file = await read<CitySurveyTileFile>("cities/" + city + "/street/" + name + ".json");
    keep(key, file ? decode(file, index, column, row, far) : EMPTY_SURVEY_TILE);
  }, () => keep(key, EMPTY_SURVEY_TILE));
  return true;
}

/** A tile's survey once it is in, or undefined where the city has none. */
export function surveyTile(city: string, column: number, row: number, far = false): CitySurveyTile | undefined {
  const kept = tiles.get(tileKey(city, column, row, far));
  if (!kept) return undefined;
  kept.drawn = true;
  kept.used = performance.now();
  return kept.tile.areas.length ? kept.tile : undefined;
}

/** The city's tiles that are in and draw a survey. */
export function* surveyTilesIn(city: string): Generator<readonly [string, CitySurveyTile]> {
  for (const [key, { tile }] of tiles) if (tile.areas.length && key.startsWith(city + ":")) yield [key, tile];
}

/** The simulation's stops the city's tiles draw in their own place, once its index is in. */
export const surveyStops = (city: string): ReadonlySet<string> | undefined => indexes.get(city)?.stops;

/** Where the city's trees stand that the map alone has in a lane, once its index is in. */
export const surveyTrees = (city: string): CitySurveyIndex["trees"] | undefined => indexes.get(city)?.trees;
/** The trees of yards and parks the map does not have, once the city's index is in. */
export const surveyYardTrees = (city: string): CitySurveyIndex["yardTrees"] | undefined => indexes.get(city)?.yardTrees;

const read2: [number, number] = [0, 0];
/**
 * Writes into `out` how far beside a simulated point its walker or tram draws, in the map's units. The shift eases in
 * once a tile is there and fades toward tiles that are not, so nobody jumps; the tiles round a drawn one are fetched.
 */
export function surveyShift(city: string, field: ShiftField, x: number, z: number, out: [number, number], now = performance.now()): void {
  out[0] = out[1] = 0;
  const index = indexes.get(city);
  if (!index) return;
  const tx = (x - index.origin[0]) / index.tileSize, tz = (z - index.origin[1]) / index.tileSize, column = Math.floor(tx), row = Math.floor(tz);
  const kept = tiles.get(tileKey(city, column, row)), grid = kept?.tile[field];
  if (!kept || !grid) return;
  kept.used = now;
  const u = tx - column, v = tz - row;
  shiftIn(grid, u, v, read2);
  if (!read2[0] && !read2[1]) return;
  let share = 0;
  for (const i of [0, 1]) for (const j of [0, 1]) {
    // A corner is as settled as the least settled tile meeting there.
    let settled = 1;
    for (const di of [i - 1, i]) for (const dj of [j - 1, j]) {
      const c = column + di, r = row + dj, near = di || dj ? tiles.get(tileKey(city, c, r)) : kept;
      if (near) settled = Math.min(settled, (now - near.since) / EASE);
      else if (index.tiles.has(c + "_" + r)) { settled = 0; if (kept.drawn) requestSurveyTile(city, c, r); }
    }
    share += Math.max(0, settled) * (i ? u : 1 - u) * (j ? v : 1 - v);
  }
  out[0] = read2[0] * share / index.unit;
  out[1] = read2[1] * share / index.unit;
}

/** How often a tile came in or went. */
export const surveyChanges = (): number => changes;
/** The tile of the survey at a point, if it is in; and in `out` the step its walkers draw at once the tile has settled. */
export function surveyAt(city: string, x: number, z: number, out?: [number, number]): CitySurveyTile | undefined {
  if (out) surveyShift(city, "walkShift", x, z, out, performance.now() + EASE);
  const index = indexes.get(city);
  return index ? tiles.get(tileKey(city, Math.floor((x - index.origin[0]) / index.tileSize), Math.floor((z - index.origin[1]) / index.tileSize)))?.tile : undefined;
}

/** Hands over files already read (tests, plain Node). */
export function provideSurvey(city: string, file: CitySurveyIndexFile, parts: Readonly<Record<string, CitySurveyTileFile>>): void {
  const index = decodeSurveyIndex(file);
  indexes.set(city, index);
  for (const [name, part] of Object.entries(parts)) {
    const far = name.startsWith(FAR), [column = 0, row = 0] = name.slice(far ? FAR.length : 0).split("_").map(Number);
    keep(tileKey(city, column, row, far), decode(part, index, column, row, far));
  }
}

/** Drops survey tiles idle for at least `idleMs` (used when resting at city overview). */
export function sweepSurveyTiles(idleMs = 12_000, now = performance.now()): number {
  let dropped = 0;
  for (const [key, { used }] of tiles) if (now - used >= idleMs) { tiles.delete(key); dropped++; }
  return dropped;
}

/** Drops cached survey index and tiles for every city other than `keepCity`. */
export function releaseSurveyCity(keepCity?: string): void {
  for (const key of [...indexes.keys()]) if (key !== keepCity) indexes.delete(key);
  const prefix = keepCity ? keepCity + ":" : "";
  for (const key of [...tiles.keys()]) if (!prefix || !key.startsWith(prefix)) tiles.delete(key);
}

/** Forgets every city's survey (tests). */
export function resetSurvey(): void {
  indexes.clear();
  tiles.clear();
}
