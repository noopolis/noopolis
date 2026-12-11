// The far level of a paged city's backdrop (city-paged-backdrop.ts): the overview (layout/city-overview-format.ts) in
// tiles of one page each. A tile draws the land inside the city's outline, the water and the parks over it, the avenues
// and the rails as bands, every block as one plain mass and every tall building on its own, through the same block
// drawing as a map's far level (city-backdrop-blocks.ts), so the city keeps its walls' look and lights after dusk.
// Each mass, ring and line belongs to the tile holding the middle of its box (a long line is cut where it crosses
// into another tile), and a tile's box grows to hold what overhangs it.
import type { MapBuilding } from "../layout/city-map-data.ts";
import { clipPolygonPieces } from "../layout/city-map-clip.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { CityOverview, OverviewMass } from "../layout/city-overview-format.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { TileBox, TileData, TileLevel, TileSpan } from "../../../shared/three/index.ts";
import { drawBlocks } from "./city-backdrop-blocks.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { BackdropSink, FacadeSink, GroundSink } from "./city-backdrop-sink.ts";
import { groundPalette, Layer, LAYERS, type Look } from "./city-ground-layers.ts";

// How wide each kind of rail is drawn (rail, tram, metro on the surface), in units.
const RAIL_WIDTH = [5, 2.5, 4];
// Indices the masses take, apart from any map building's, so each keeps its own shade.
const MASS_INDEX = 1 << 24;

type Box = [number, number, number, number];
interface OverviewItems { masses: MapBuilding[]; water: Point2[][]; green: Point2[][]; roads: { width: number; points: Point2[] }[]; rails: { kind: number; points: Point2[] }[] }

const boxOf = (points: readonly Point2[], pad = 0): Box => {
  let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
  for (const [x, z] of points) [l, r, n, f] = [Math.min(l, x), Math.max(r, x), Math.min(n, z), Math.max(f, z)];
  return [l - pad, r + pad, n - pad, f + pad];
};

/** Cuts a line where it crosses from one tile of `size` into another: each piece ends on the first point past its
 *  tile, where the next one starts. */
export function cutLine(points: readonly Point2[], left: number, near: number, size: number): Point2[][] {
  const tile = ([x, z]: Point2): string => Math.floor((x - left) / size) + "," + Math.floor((z - near) / size);
  if (points.length < 2) return [];
  const pieces: Point2[][] = [];
  let piece: Point2[] = [points[0]!], at = tile(points[0]!);
  for (const point of points.slice(1)) {
    piece.push(point);
    const here = tile(point);
    if (here === at) continue;
    pieces.push(piece);
    [piece, at] = [[point], here];
  }
  if (piece.length >= 2) pieces.push(piece);
  return pieces;
}

/** The overview's far level: one tile a page, from zoom 0 until `until`. */
export function overviewLevel(overview: CityOverview, city: string, until: number): TileLevel {
  const { grid } = overview, size = grid.size, items = new Map<number, OverviewItems>(), boxes = new Map<number, Box>();
  const keyOf = (box: Box): number => {
    const column = Math.min(grid.columns - 1, Math.max(0, Math.floor(((box[0] + box[1]) / 2 - grid.left) / size)));
    const row = Math.min(grid.rows - 1, Math.max(0, Math.floor(((box[2] + box[3]) / 2 - grid.near) / size)));
    return row * grid.columns + column;
  };
  const place = (box: Box): OverviewItems => {
    const key = keyOf(box), known = boxes.get(key);
    if (known) [known[0], known[1], known[2], known[3]] = [Math.min(known[0], box[0]), Math.max(known[1], box[1]), Math.min(known[2], box[2]), Math.max(known[3], box[3])];
    else boxes.set(key, [...box]);
    let held = items.get(key);
    if (!held) items.set(key, held = { masses: [], water: [], green: [], roads: [], rails: [] });
    return held;
  };
  // Every page square is ground the tile covers, so the land always has a tile to draw on.
  for (const key of overview.pages.keys()) {
    const [column = 0, row = 0] = key.split("-").map(Number), l = grid.left + column * size, n = grid.near + row * size;
    place([l, l + size, n, n + size]);
  }
  let top = 0;
  [...overview.blocks, ...overview.towers].forEach((mass: OverviewMass, i) => {
    const [l, r, n, f] = mass.box, centre: Point2 = [(l + r) / 2, (n + f) / 2];
    top = Math.max(top, mass.top);
    place([l, r, n, f]).masses.push({ index: MASS_INDEX + i, rings: [mass.ring], use: "house", roof: "flat", top: mass.top, base: 0, year: 0, centre, box: mass.box });
  });
  for (const ring of overview.water) place(boxOf(ring)).water.push(ring);
  for (const ring of overview.green) place(boxOf(ring)).green.push(ring);
  for (const road of overview.roads)
    for (const points of cutLine(road.points, grid.left, grid.near, size)) place(boxOf(points, road.width)).roads.push({ width: road.width, points });
  for (const rail of overview.rails)
    for (const points of cutLine(rail.points, grid.left, grid.near, size)) place(boxOf(points, 3)).rails.push({ kind: rail.kind, points });
  const palette = groundPalette(city);
  return {
    size, from: 0, until, floor: GROUND_Y, ceiling: GROUND_Y + top,
    box: (column, row): TileBox | null => boxes.get(row * grid.columns + column) ?? null,
    build(column, row): TileData {
      const held = items.get(row * grid.columns + column), sink = new BackdropSink(1 << 14), facades = new FacadeSink(1 << 14);
      const ground = new GroundSink(LAYERS, 1 << 12), spans = new Map<number, TileSpan>();
      const l = grid.left + column * size, n = grid.near + row * size;
      const square: Point2[] = [[l, n], [l + size, n], [l + size, n + size], [l, n + size]];
      const flat = (layer: number, rings: readonly Point2[][], look: Look): void => {
        for (const ring of rings) ground.polygon(layer, [ring], GROUND_Y, look.color, look.surface);
      };
      flat(Layer.land, clipPolygonPieces(overview.outline, square, true), palette.land);
      if (held) {
        flat(Layer.water, held.water, palette.water);
        flat(Layer.cover, held.green, palette.cover.grass);
        const band = (layer: number, points: readonly Point2[], half: number, look: Look): void => {
          const [a, b] = ribbonEdges(points, half);
          for (let i = 0; i + 1 < a.length; i++)
            ground.quad(layer, [a[i]![0], GROUND_Y, a[i]![1]], [a[i + 1]![0], GROUND_Y, a[i + 1]![1]],
              [b[i + 1]![0], GROUND_Y, b[i + 1]![1]], [b[i]![0], GROUND_Y, b[i]![1]], look.color, look.surface);
        };
        for (const road of held.roads) band(Layer.main, road.points, road.width / 2, palette.asphalt);
        for (const rail of held.rails) band(Layer.track, rail.points, (RAIL_WIDTH[rail.kind] ?? 4) / 2, palette.ballast);
        drawBlocks(sink, facades, held.masses, spans, (b) => b.rings, city);
      }
      return { flats: sink.result(), facades: facades.result(), ...ground.result() };
    },
  };
}
