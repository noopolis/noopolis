// What the near level of the city already stands on the street before the bake adds anything: its props with their real
// models (lamps, bollards, benches, bins, racks), and the railings of its bridges.
import { pinLook } from "../src/worlds/core/index.ts";
import type { CityMap, MapFurniture } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { BRIDGE_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { cityBackdrop } from "../src/worlds/engines/street/three/city-backdrop.ts";
import { BackdropSink } from "../src/worlds/engines/street/three/city-backdrop-sink.ts";
import { drawParapets } from "../src/worlds/engines/street/three/city-bridge-parapets.ts";
import { BodyGrid, placedBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";
import { amsterdamStreetMesh, preloadAmsterdamStreetAssets, preloadStreetKit, type TileProp, type TileSource } from "../src/worlds/shared/three/index.ts";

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

const SEATS = ["street-bike-rack", "street-bench", "street-bin"] as const, POSTS = new Set(["lamp", "bollard", "crossing", "signals"]);

/** The bodies of the map's own racks, benches and bins, and which of these items a moving vehicle would drive through. */
export function standingSeats(map: CityMap, props: readonly TileProp[], moving: BodyGrid): { seats: BodyGrid; inWay: MapFurniture[] } {
  const seats = new BodyGrid(), inWay = new Set<MapFurniture>(), meshes = new Set(SEATS.map((kind) => amsterdamStreetMesh(kind, "near")));
  const items = map.furniture.filter(({ kind }) => !POSTS.has(kind));
  for (const prop of props) if (meshes.has(prop.near)) {
    const body = placedBody(prop), far = ({ at }: MapFurniture): number => Math.hypot(at[0] - prop.at[0], at[1] - prop.at[2]);
    seats.add(body);
    if (moving.meets(body)) inWay.add(items.reduce((a, b) => far(b) < far(a) ? b : a));
  }
  return { seats, inWay: [...inWay] };
}
