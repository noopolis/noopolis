// The trees and bushes that the street tiles bring to the yards (city-yard-codes.ts). They join the city's own trees when
// their tile is in, behind them in the list, so that every tree before keeps its number and its instance floats.
import type { CityMap } from "../layout/city-map-data.ts";
import { streetIndex, streetTileCount, streetTilesIn } from "../layout/city-street-tiles.ts";
import { decodeYardPlants } from "../layout/city-yard-codes.ts";
import type { TreeCell, TreeSource } from "../../../shared/three/index.ts";
import { cityYardTreeField } from "./city-yard-trees.ts";
import { yardBushes } from "./city-yard-plants.ts";

export function withTileYards(map: CityMap, base: TreeSource): TreeSource {
  const { stride } = base, seen = new Set<string>(), sources = [base], starts = [0], owner: number[] = [];
  const cells: TreeCell[] = [...base.cells];
  let count = base.count, tiles = 0, day = NaN, data = new Float32Array(0);
  const add = (source: TreeSource | null): void => {
    if (!source) return;
    const start = count;
    for (const cell of source.cells) cells.push({ ...cell, trees: cell.trees.map((i) => i + start) });
    for (let i = 0; i < source.count; i++) owner.push(sources.length);
    sources.push(source);
    starts.push(start);
    count += source.count;
    if (!Number.isNaN(day)) lay(sources.length - 1);
  };
  // The floats of the trees before stay where they are: the draws read them again only when the array is a new one.
  const lay = (k: number): void => {
    if (data.length < count * stride) {
      const more = new Float32Array(Math.ceil(count * 1.25) * stride);
      more.set(data);
      data = more;
    }
    data.set(sources[k]!.instances(day), starts[k]! * stride);
  };
  const sync = (): void => {
    const index = streetIndex(map.city), now = streetTileCount(map.city);
    if (!index || now === tiles) return;
    tiles = now;
    for (const [key, { yard }] of streetTilesIn(map.city)) {
      if (!yard || seen.has(key) || !key.startsWith(map.city + ":")) continue;
      seen.add(key);
      const [column = 0, row = 0] = key.slice(map.city.length + 1).split("_").map(Number), { origin, tileSize } = index;
      const { trees, shrubs } = decodeYardPlants(yard, origin[0] + column * tileSize, origin[1] + row * tileSize);
      add(cityYardTreeField(map, trees));
      add(yardBushes(map, shrubs));
    }
  };
  return {
    stride,
    get cells() { sync(); return cells; },
    get count() { sync(); return count; },
    places() { sync(); return count; },
    model(tree, lod, on) {
      const k = tree < base.count ? 0 : owner[tree - base.count]!;
      return sources[k]!.model(tree - starts[k]!, lod, on);
    },
    instances(on) {
      sync();
      if (on !== day) {
        day = on;
        data = new Float32Array(0);
        for (let k = sources.length - 1; k >= 0; k--) lay(k);
      }
      return data;
    },
  };
}
