// What the tests of Amsterdam's photo fronts share: its files, and a street whose things are here from the start.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { preloadAmsterdamStreetAssets } from "../../../shared/three/index.ts";
import type { backdropPainter } from "../../../shared/view/index.ts";
import type { CityStreetIndexFile } from "../layout/city-map-street.ts";
import { provideStreetIndex } from "../layout/city-street-tiles.ts";

export const amsterdamFile = (file: string): string =>
  readFileSync(path.resolve(import.meta.dirname, "../../../../../../registry/cities/amsterdam", file), "utf8");

/** The near tiles wait for the models and the list of what stands on the street. A loop of frames lets neither arrive,
 *  so a test has them first, with no things on any tile. `resetStreetTiles` takes them away again. */
export async function streetThingsFirst(): Promise<void> {
  await preloadAmsterdamStreetAssets();
  provideStreetIndex("amsterdam", { ...JSON.parse(amsterdamFile("street.json")) as CityStreetIndexFile, tiles: [] });
}

/** Whether every tile stands and every fade is over. The models of the trees may still load: how long they take says
 *  nothing about the tiles, so a count of what is pending cannot tell. */
export function tilesStand(painter: ReturnType<typeof backdropPainter>): boolean {
  const { pending, asyncOnly } = painter.stats()!;
  return !pending || !!asyncOnly;
}

/** Draws until `settled`, and fails instead of drawing for ever. Fades last a time, not a number of frames. */
export function drawUntil<T>(draw: () => T, settled: (drawn: T) => boolean, ms = 45_000): T {
  const end = performance.now() + ms;
  do {
    const drawn = draw();
    if (settled(drawn)) return drawn;
  } while (performance.now() < end);
  return assert.fail(`not settled after ${ms} ms`);
}
