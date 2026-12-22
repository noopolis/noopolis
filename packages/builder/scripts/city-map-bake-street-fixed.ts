// What the near level of the city already stands on the street before the bake adds anything: its props with their real
// models (lamps, bollards, benches, bins, racks), and the railings of its bridges.
import { pinLook } from "../src/worlds/core/index.ts";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { BRIDGE_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { cityBackdrop } from "../src/worlds/engines/street/three/city-backdrop.ts";
import { BackdropSink } from "../src/worlds/engines/street/three/city-backdrop-sink.ts";
import { drawParapets } from "../src/worlds/engines/street/three/city-bridge-parapets.ts";
import { preloadAmsterdamStreetAssets, preloadStreetKit, type TileProp, type TileSource } from "../src/worlds/shared/three/index.ts";

/** Loads the models the near level draws with; call it before anything asks for their sizes. */
export async function loadStreetModels(): Promise<void> {
  pinLook("detailed");
  await Promise.all([preloadStreetKit(), preloadAmsterdamStreetAssets()]);
}

/** The city's own tiles, ready to build. */
export function streetTiles(map: CityMap): TileSource {
  const { tiles } = cityBackdrop(map, new Set());
  while (tiles.prepare && !tiles.prepare());
  return tiles;
}

export function fixedStreetProps(map: CityMap, tiles: TileSource): { props: TileProp[]; railings: TileProp[] } {
  const near = tiles.levels[3]!, [l, r, n, f] = map.bounds, props: TileProp[] = [];
  for (let column = 0; column < Math.ceil((r - l) / near.size); column++) for (let row = 0; row < Math.ceil((f - n) / near.size); row++) {
    if (near.box(column, row)) props.push(...near.build(column, row).props ?? []);
  }
  const sink = new BackdropSink(1024, map.city);
  drawParapets(sink, map.ways, map.city, map, map.cover);
  return { props, railings: sink.props.filter((p) => Math.abs(p.at[1] - BRIDGE_Y) < 0.05) };
}
