// What the tests of Amsterdam's photo fronts share: its files, and a street whose things are here from the start.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { preloadAmsterdamStreetAssets } from "../../../shared/three/index.ts";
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

/** Draws until `settled`, and fails instead of drawing for ever. */
export function drawUntil<T>(draw: () => T, settled: (drawn: T) => boolean, frames = 20_000): T {
  for (let i = 0; i < frames; i++) {
    const drawn = draw();
    if (settled(drawn)) return drawn;
  }
  return assert.fail(`not settled after ${frames} frames`);
}
