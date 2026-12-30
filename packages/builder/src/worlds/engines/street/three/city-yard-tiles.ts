// The trees and bushes that the street tiles bring to the yards (city-yard-codes.ts). They join the city's own trees when
// their tile is in, behind them in the list, so that every tree before keeps its number and its instance floats.
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { YardShrub, YardTree } from "../layout/city-map-yards.ts";
import { streetIndex, streetTileCount, streetTilesIn } from "../layout/city-street-tiles.ts";
import { decodeYardPlants } from "../layout/city-yard-codes.ts";
import { TrunkGrid } from "../layout/city-yards-walls.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { TreeCell, TreeSource } from "../../../shared/three/index.ts";
import { CrownCover } from "./city-yard-crowns.ts";
import { yardBushes } from "./city-yard-plants.ts";

// A tree of a yard lower than this, in metres, is a shrub with leaves down to the ground: lilac, laurel, hazel.
const SHRUB = 4;
const asShrub = ({ at, heightM, widthRatio }: YardTree): YardShrub =>
  ({ at, radius: heightM * Math.min(0.9, widthRatio) / 2 / CITY_UNIT, height: heightM / CITY_UNIT, evergreen: false, color: [0, 0, 0] });

/** `treeField` comes from the caller: the trees of a yard ask for the late look themselves. */
export function withTileYards(
  map: CityMap, base: TreeSource,
  treeField: (map: CityMap, trees: readonly YardTree[], side: number, trunks?: TrunkGrid) => TreeSource | null,
): TreeSource {
  const { stride } = base, seen = new Set<string>(), sources = [base], starts = [0], owner: number[] = [];
  const cells: TreeCell[] = [...base.cells], crowns = new CrownCover(), trunks = new TrunkGrid();
  let count = base.count, tiles = 0, day = NaN, data = new Float32Array(0);
  // The day on the screen where it is known: then nothing is laid out twice.
  const shown = (): number => Number.isNaN(day) ? 170 : day;
  const add = (source: TreeSource | null): void => {
    if (!source) return;
    const start = count, places = source.instances(shown());
    crowns.add(source.cells, places, stride);
    for (const cell of crowns.split(source, places)) cells.push({ ...cell, trees: cell.trees.map((i) => i + start) });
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
    if (!tiles) {
      const places = base.instances(shown());
      for (const cell of base.cells) if (!cell.own) for (const tree of cell.trees) {
        const at = tree * stride;
        trunks.add(places[at]!, places[at + 2]!);
      }
      crowns.add(base.cells, places, stride);
      cells.splice(0, cells.length, ...crowns.split(base, places));
    }
    tiles = now;
    for (const [key, { yard }] of streetTilesIn(map.city)) {
      if (!yard || seen.has(key) || !key.startsWith(map.city + ":")) continue;
      seen.add(key);
      const [column = 0, row = 0] = key.slice(map.city.length + 1).split("_").map(Number), { origin, tileSize } = index;
      const corner: Point2 = [origin[0] + column * tileSize, origin[1] + row * tileSize];
      const { trees, shrubs } = decodeYardPlants(yard, ...corner);
      const tall = trees.filter((tree) => tree.heightM >= SHRUB), low = trees.filter((tree) => tree.heightM < SHRUB);
      add(treeField(map, tall, Infinity, trunks));
      add(yardBushes(map, [...shrubs, ...low.map(asShrub)], corner));
    }
  };
  // Asked once a frame (pickTrees), so only this looks for new tiles: the look and the city's data behind it are slow to ask.
  return {
    stride, cells, limitFromAbove: 24, phoneLimitFromAbove: 6, screenPointsFromAbove: [155, 225, 240, 220, 300],
    get count() { return count; },
    places() { sync(); return count; },
    model(tree, lod, on) {
      const k = tree < base.count ? 0 : owner[tree - base.count]!;
      return sources[k]!.model(tree - starts[k]!, lod, on);
    },
    instances(on) {
      if (on !== day) {
        day = on;
        data = new Float32Array(0);
        for (let k = sources.length - 1; k >= 0; k--) lay(k);
      }
      return data;
    },
  };
}
