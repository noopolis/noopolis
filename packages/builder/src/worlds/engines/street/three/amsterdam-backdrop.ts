// The real map of Amsterdam's old centre around a scene, as a quadtree of tiles in four levels the scene painter
// streams in (shared/three/map-tiles.ts):
// - ground, 192-unit tiles at every zoom: the ground, canals with their quay edges, land cover, streets and
//   bridges, and rails, in six-float vertices (x, y, z, r, g, b);
// - blocks, 192-unit tiles from afar: each building as a plain block with a flat roof (amsterdam-backdrop-blocks.ts);
// - houses, 96-unit tiles nearer, each block tile standing in for its four until they are built: every building the
//   scene does not draw itself as a place, with gables, spires and party walls cut down, and the elms;
// - detail, 48-unit tiles zoomed in: street-level detail (amsterdam-detail.ts).
// Walls go apart as ten-float facade vertices whose windows the shader draws, the red-light streets' ground floors
// glowing red. Each tile records the vertices every building takes, so a building opened in the cutaway, and those
// standing in front of it, can be left out of the solid city.
import { BRIDGE_Y, GROUND_Y, WATER_Y, coverY } from "../layout/amsterdam-map-levels.ts";
import type { CoverKind } from "../layout/amsterdam-map-format.ts";
import type { AmsterdamMap } from "../layout/amsterdam-map-data.ts";
import { AMSTERDAM_WATER } from "../layout/skin-amsterdam.ts";
import { mapBuildingIndex } from "../layout/amsterdam-map-visit.ts";
import type { Backdrop } from "../../../shared/three/city-mesh.ts";
import type { TileData, TileSpan, TileSource } from "../../../shared/three/map-tiles.ts";
import { drawBuildings, type BuildingOptions } from "./amsterdam-backdrop-buildings.ts";
import { drawBlocks } from "./amsterdam-backdrop-blocks.ts";
import { backdropGhosts, ghostLines } from "./amsterdam-backdrop-ghosts.ts";
import { BackdropIndex, GROUND_TILE, HOUSE_TILE } from "./amsterdam-backdrop-index.ts";
import { drawQuays, drawRails, drawTrees, drawWays } from "./amsterdam-backdrop-lines.ts";
import { BackdropSink, FacadeSink, rgb, type Rgb } from "./amsterdam-backdrop-sink.ts";
import { amsterdamDetail } from "./amsterdam-detail.ts";

export { shellPaint, skippedBuilding } from "./amsterdam-backdrop-buildings.ts";

// Canvas pixels per unit from which the houses replace the blocks.
export const HOUSES_FROM = 1.5;
// The highest a tree reaches over the ground.
const CROWN = 6.5;
const GROUND = rgb("#776a60");
const WATER = rgb(AMSTERDAM_WATER);
const COVER: Record<CoverKind, Rgb> = {
  square: rgb("#9c8d7e"),
  parking: rgb("#66625e"),
  grass: rgb("#647f47"),
  garden: rgb("#58733f"),
  trees: rgb("#4a6a3e"),
  flowerbed: rgb("#76683f"),
  playground: rgb("#a8916c"),
  pitch: rgb("#5a8446"),
  platform: rgb("#8d8780"),
  pier: rgb("#6b5848"),
  bridge: rgb("#7b6a5d"),
  construction: rgb("#958667"),
};

/** The map's backdrop, leaving out the buildings in `skip` (and any outline's parts when the outline is in it). */
export function amsterdamBackdrop(map: AmsterdamMap, skip: ReadonlySet<number>, options: BuildingOptions = {}): Backdrop {
  const index = new BackdropIndex(map, skip);
  const top = map.buildings.reduce((high, b) => Math.max(high, b.top), 0);
  const [l, r, n, f] = map.bounds;
  const tiles: TileSource = {
    left: index.left, near: index.near, width: index.width, depth: index.depth,
    prepare: () => index.prepare(),
    levels: [
      {
        size: GROUND_TILE, from: 0, floor: GROUND_Y, ceiling: BRIDGE_Y + 0.4,
        box: (column, row) => index.groundBoxes.get(index.keyAt(GROUND_TILE, column, row)) ?? null,
        build: (column, row) => groundTile(map, index, index.keyAt(GROUND_TILE, column, row)),
      },
      {
        size: GROUND_TILE, from: 0, until: HOUSES_FROM, floor: GROUND_Y, ceiling: GROUND_Y + top,
        box: (column, row) => index.blockBoxes.get(index.keyAt(GROUND_TILE, column, row)) ?? null,
        build(column, row) {
          const sink = new BackdropSink(1 << 16), facades = new FacadeSink(1 << 16), spans = new Map<number, TileSpan>();
          drawBlocks(sink, facades, index.blocks.get(index.keyAt(GROUND_TILE, column, row)) ?? [], spans,
            (b) => index.blockRings.get(b.index) ?? []);
          return { flats: sink.result(), facades: facades.result(), spans };
        },
      },
      {
        size: HOUSE_TILE, from: HOUSES_FROM, standIn: 1, floor: GROUND_Y, ceiling: GROUND_Y + Math.max(top, CROWN),
        box: (column, row) => index.houseBoxes.get(index.keyAt(HOUSE_TILE, column, row)) ?? null,
        build: (column, row) => houseTile(map, index, index.keyAt(HOUSE_TILE, column, row), options),
      },
      amsterdamDetail(() => {
        if (!index.detail) throw new Error("The backdrop's index is still being built");
        return index.detail;
      }),
    ],
  };
  const land = new BackdropSink(1 << 10);
  land.polygon([map.outline], GROUND_Y, GROUND);
  return {
    tiles,
    land: land.result(),
    reach: Math.max(-l, r) + Math.max(-n, f) + GROUND_Y + top,
    buildingsOf(id) {
      const building = index.building(mapBuildingIndex(id) ?? -1);
      return building ? [building.index, ...building.parts ?? []] : [];
    },
    ghosts: (focus, view, opened) => backdropGhosts(index, focus, view, new Set(opened)),
    ghostLines: (buildings) => ghostLines(index, buildings),
  };
}

function groundTile(map: AmsterdamMap, index: BackdropIndex, key: number): TileData {
  const items = index.ground.get(key), sink = new BackdropSink(1 << 16);
  if (!items) return { flats: sink.result() };
  if (items.outline) sink.polygon([map.outline], GROUND_Y, GROUND);
  const water = items.water.map((i) => map.water[i]!);
  for (const rings of water) sink.polygon(rings, WATER_Y, WATER);
  drawQuays(sink, water);
  for (const i of items.cover) {
    const cover = map.cover[i]!;
    sink.polygon(cover.rings, coverY(cover.kind), COVER[cover.kind]);
  }
  drawWays(sink, items.ways.map((i) => map.ways[i]!));
  drawRails(sink, items.rails.map((i) => map.rails[i]!));
  return { flats: sink.result() };
}

function houseTile(map: AmsterdamMap, index: BackdropIndex, key: number, options: BuildingOptions): TileData {
  const sink = new BackdropSink(1 << 16), facades = new FacadeSink(1 << 16), spans = new Map<number, TileSpan>();
  const owned = index.houses.get(key) ?? [];
  if (owned.length) {
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const { box } of owned) [x0, x1, z0, z1] = [Math.min(x0, box[0]), Math.max(x1, box[1]), Math.min(z0, box[2]), Math.max(z1, box[3])];
    const around = index.housesIn([x0 - 0.1, x1 + 0.1, z0 - 0.1, z1 + 0.1]);
    drawBuildings(sink, { facades, red: index.red, spans }, owned, around, index.outlineOf, options);
  }
  drawTrees(sink, map.trees, index.trees.get(key) ?? []);
  return { flats: sink.result(), facades: facades.result(), spans };
}
