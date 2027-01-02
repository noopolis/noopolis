import { GROUND_TILE, HOUSE_TILE } from "../layout/city-detail-grid.ts";
// Which parts of the Amsterdam map each backdrop tile draws, worked out a step at a time so no frame waits on the
// whole map. Everything flat (the ground, water and quays, land cover, ways, their junctions and rails, the street
// trees' pits) belongs to the 192-unit ground tile holding the middle of its box; a building to the 192-unit block
// tile and the 96-unit house tile holding its middle, a tree to the house tile it stands in. A tile's box grows to
// hold what overhangs it. The near-camera detail keeps its own index over 48-unit tiles (city-detail-index.ts),
// and the night light is baked once (city-backdrop-light.ts), as the last steps.
import type { CityMap, MapBuilding, MapCover } from "../layout/city-map-data.ts";
import { boxOf as boundsOf } from "../layout/city-map-plane.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { hasAmsterdamStreetAssets, type LightMap, type TileBox } from "../../../shared/three/index.ts";
import { housesOf, yardsOf } from "../layout/city-yards-detailed.ts";
import { streetDataEnabled, streetIndex } from "../layout/city-street-tiles.ts";
import { houseboatPrism } from "../layout/city-canal-level.ts";
import { boxesOverlap } from "../layout/city-map-clip.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { nightWindowFrontsInSteps } from "../layout/city-map-night-windows.ts";
import { screenFrontsInSteps, type ScreenFront } from "../layout/city-map-screens.ts";
import { DetailIndex, TILE as DETAIL_TILE } from "./city-detail-index.ts";
import { inAmsterdamHall } from "./amsterdam-train-hall.ts";
import { skippedBuilding } from "./city-backdrop-buildings.ts";
import { isParisBirHakeimViaductBlocker } from "./station-place-paris.ts";
import { blockRings } from "./city-backdrop-blocks.ts";
import { drawsLandmark, landmarkOwner } from "./city-backdrop-landmarks.ts";
import { cityLandmarkTop, mapLandmark } from "../layout/city-map-landmarks.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { bakeLightInSteps } from "./city-backdrop-light.ts";
import type { GroundParts } from "./city-ground.ts";
import { groundPalette } from "./city-ground-layers.ts";
import { applyWaySurfaces, coverLookup, junctionsInSteps, type CoverAt } from "./city-ground-ways.ts";
import { coversFollowLand } from "./city-terrain-streets.ts";
import { roadCoverInSteps } from "./city-ground-walk-cut.ts";
import { GroundWidths } from "./city-ground-widths.ts";
import { junctionCores } from "./city-junction-cores.ts";
import { HULL_REACH } from "./city-houseboat-hull.ts";
import { cityRoadNorms } from "../layout/city-traffic-config.ts";

export { GROUND_TILE, HOUSE_TILE };
// Buildings indexed per step.
const CHUNK = 100;

export interface GroundItems extends GroundParts {
  water: number[]; cover: number[]; yardPatches: number[]; ways: number[]; rails: number[]; junctions: GroundParts["junctions"][number][]; trees: number[];
}
// Edge of the cells covers are found by.
const COVER_CELL = 24;
// How far past a tile's edge its land looks for covers, so that two tiles cut their shared edge alike.
const COVER_REACH = 18;
type Box = [number, number, number, number];

const grow = (boxes: Map<number, Box>, key: number, [l, r, n, f]: readonly number[]): void => {
  const box = boxes.get(key);
  if (!box) boxes.set(key, [l!, r!, n!, f!]);
  else [box[0], box[1], box[2], box[3]] = [Math.min(box[0], l!), Math.max(box[1], r!), Math.min(box[2], n!), Math.max(box[3], f!)];
};
const boxOf = (points: readonly Point2[], pad = 0): Box => { const [l, r, n, f] = boundsOf(points); return [l - pad, r + pad, n - pad, f + pad]; };
const push = <K, T>(lists: Map<K, T[]>, key: K, item: T): void => { const list = lists.get(key); if (list) list.push(item); else lists.set(key, [item]); };

export class BackdropIndex {
  readonly map: CityMap;
  readonly blockSkip: ReadonlySet<number>;
  skip: ReadonlySet<number>;
  readonly left: number;
  readonly near: number;
  readonly width: number;
  readonly depth: number;
  readonly ground = new Map<number, GroundItems>();
  readonly blocks = new Map<number, MapBuilding[]>();
  readonly houses = new Map<number, MapBuilding[]>();
  readonly yardSheds = new Map<number, number[]>();
  readonly yardDividers = new Map<number, number[]>();
  readonly yardShrubs = new Map<number, number[]>();
  readonly yardProps = new Map<number, number[]>();
  readonly yardDetailBoxes = new Map<number, Box>();
  readonly trees = new Map<number, number[]>();
  readonly groundBoxes = new Map<number, Box>();
  readonly blockBoxes = new Map<number, Box>();
  readonly houseTops = new Map<number, number>();
  readonly houseBoxes = new Map<number, Box>();
  // Each block's rings (outer and courtyard holes), by building index.
  readonly blockRings = new Map<number, Point2[][]>();
  red: ReadonlyMap<number, ReadonlySet<number>> = new Map();
  screens: ReadonlyMap<number, ScreenFront> = new Map();
  detail: DetailIndex | null = null;
  light: LightMap | null = null;
  private readonly covers = new Map<string, MapCover[]>();
  // The highest roof.
  readonly top: number;
  private readonly steps: Generator<void, void>;
  private done = false;
  private streetApplied = false;
  private bagHouseboats = false;
  private readonly houseboatTiles = new Set<number>();
  private readonly shapedHouseTiles = new Set<number>();

  get hasBagHouseboats(): boolean { return this.bagHouseboats; }
  lateHouseTag(key: number): number { return (this.streetApplied && this.shapedHouseTiles.has(key) ? 1 : 0) | (this.bagHouseboats && this.houseboatTiles.has(key) ? 2 : 0); }

  private groundSlot(box: Box): GroundItems {
    const key = this.key(GROUND_TILE, [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2]);
    grow(this.groundBoxes, key, box);
    let items = this.ground.get(key);
    if (!items) this.ground.set(key, (items = { outline: false, water: [], cover: [], yardPatches: [], ways: [], rails: [], junctions: [], trees: [] }));
    return items;
  }

  private expandStreetBoxes(idx: NonNullable<ReturnType<typeof streetIndex>>): void {
    for (const slot of idx.tiles) {
      const [col = 0, row = 0] = slot.split("_").map(Number);
      const x0 = this.left + col * DETAIL_TILE, z0 = this.near + row * DETAIL_TILE;
      grow(this.yardDetailBoxes, this.keyAt(DETAIL_TILE, col, row), [x0 - 4.5, x0 + DETAIL_TILE + 4.5, z0 - 4.5, z0 + DETAIL_TILE + 4.5]);
    }
  }

  // Apply street index and BAG houseboat assets if they arrive after initial indexing (e.g. automatic zoom-in).
  syncStreet(): number {
    if (!this.done || !streetDataEnabled(this.map.city)) return 0;
    const stIndex = streetIndex(this.map.city);
    if (stIndex && !this.streetApplied) {
      this.streetApplied = true;
      if (stIndex.waySurfaces) {
        const palette = groundPalette(this.map.city);
        for (const items of this.ground.values()) applyWaySurfaces(items.junctions, palette, stIndex.waySurfaces);
      }
      const patches = stIndex.yards?.more ? yardsOf(this.map)?.patches : undefined;
      for (let i = this.map.yards?.patches.length ?? 0; patches && i < patches.length; i++)
        this.groundSlot([...patches[i]!.box] as Box).yardPatches.push(i);
      const shaped = stIndex.yards?.houses.length ? housesOf(this.map) : undefined;
      for (const { index: id } of stIndex.yards?.houses ?? []) {
        const next = shaped?.[id], prev = this.map.buildings[id];
        if (!next || !prev) continue;
        const oldKey = this.key(HOUSE_TILE, prev.centre), newKey = this.key(HOUSE_TILE, next.centre);
        this.shapedHouseTiles.add(oldKey);
        this.shapedHouseTiles.add(newKey);
        const list = this.houses.get(oldKey);
        if (list) this.houses.set(oldKey, list.filter((b) => b.index !== id));
        if (this.drawsHouse(next)) {
          push(this.houses, newKey, next);
          grow(this.houseBoxes, newKey, next.box);
          this.houseTops.set(newKey, Math.max(this.houseTops.get(newKey) ?? 0, GROUND_Y + next.top));
        }
      }
      this.expandStreetBoxes(stIndex);
    }
    const hasBag = hasAmsterdamStreetAssets() && !!stIndex && stIndex.tiles.size > 0;
    if (hasBag && !this.bagHouseboats) {
      this.bagHouseboats = true;
      const expanded = new Set(this.skip);
      for (const b of this.map.buildings) if (b.use === "houseboat") expanded.add(b.index);
      this.skip = expanded;
      for (const key of this.houseboatTiles) {
        const kept = this.houses.get(key)?.filter((b) => b.use !== "houseboat");
        if (kept?.length) this.houses.set(key, kept); else this.houses.delete(key);
      }
    }
    return (this.streetApplied ? 1 : 0) | (this.bagHouseboats ? 2 : 0);
  }

  constructor(map: CityMap, skip: ReadonlySet<number>, streamed = false) {
    this.map = map;
    this.blockSkip = skip;
    this.skip = skip;
    const [l, r, n, f] = map.bounds;
    [this.left, this.near, this.width, this.depth] = [l, n, r - l, f - n];
    const streetscape = cityStreetscape(map.city);
    // A landmark's model may rise over its mapped parts (a spire's vane), and dressed rooftops carry tanks/billboards.
    this.top = Math.max(cityLandmarkTop(map.city) + map.maxGroundOffset, map.buildings.reduce((high, b) => Math.max(high, b.top), 0)) + (streetscape?.rooftopHeadroom ?? 0);
    this.steps = this.work(streamed);
  }

  // One step of indexing; true once the index is whole.
  prepare(): boolean { return (this.done ||= !!this.steps.next().done); }

  // The key of the tile of edge `size` holding a point.
  key(size: number, [x, z]: Point2): number {
    const columns = Math.max(1, Math.ceil(this.width / size)), rows = Math.max(1, Math.ceil(this.depth / size));
    return Math.min(rows - 1, Math.max(0, Math.floor((z - this.near) / size))) * columns + Math.min(columns - 1, Math.max(0, Math.floor((x - this.left) / size)));
  }

  keyAt(size: number, column: number, row: number): number { return row * Math.max(1, Math.ceil(this.width / size)) + column; }

  building(index: number): MapBuilding | undefined {
    const at = this.map.buildings[index];
    return at?.index === index ? at : this.map.buildings.find((b) => b.index === index);
  }

  // The outline a part belongs to.
  readonly outlineOf = (part: MapBuilding): MapBuilding | undefined => part.partOf === undefined ? undefined : this.building(part.partOf);

  // Whether the house tiles draw a building, and the block tiles.
  drawsHouse(building: MapBuilding): boolean { return !skippedBuilding(building, this.skip) && !isParisBirHakeimViaductBlocker(this.map, building) && !inAmsterdamHall(this.map, building) && (building.rings[0]?.length ?? 0) >= 3; }
  drawsBlock(building: MapBuilding): boolean { return !skippedBuilding(building, this.blockSkip) && !isParisBirHakeimViaductBlocker(this.map, building) && !inAmsterdamHall(this.map, building) && (building.rings[0]?.length ?? 0) >= 3; }

  // The buildings the house tiles draw whose box meets `box`.
  housesIn([l, r, n, f]: TileBox): MapBuilding[] {
    const reach = Math.max(r - l, f - n) / 2;
    return this.map.buildingsNear((l + r) / 2, (n + f) / 2, reach).filter((b) => this.drawsHouse(b) &&
      b.box[0] <= r && b.box[1] >= l && b.box[2] <= f && b.box[3] >= n);
  }

  // The trees standing in `box`, by their index in the map's list (a ghosted tree is `-(index + 1)` in a tile's spans).
  treesIn([l, r, n, f]: TileBox): number[] {
    const columns = Math.max(1, Math.ceil(this.width / HOUSE_TILE)), rows = Math.max(1, Math.ceil(this.depth / HOUSE_TILE));
    const cell = (v: number, from: number, count: number): number => Math.min(count - 1, Math.max(0, Math.floor((v - from) / HOUSE_TILE)));
    const out: number[] = [];
    for (let row = cell(n, this.near, rows); row <= cell(f, this.near, rows); row++)
      for (let column = cell(l, this.left, columns); column <= cell(r, this.left, columns); column++)
        for (const i of this.trees.get(row * columns + column) ?? []) {
          const [x, z] = this.map.trees[i]!;
          if (x >= l && x <= r && z >= n && z <= f) out.push(i);
        }
    return out;
  }

  // The land cover lying under a point.
  readonly coverAt: CoverAt = (x, z) => coverLookup(this.covers.get(Math.floor(x / COVER_CELL) + "/" + Math.floor(z / COVER_CELL)) ?? [])(x, z);

  private *work(streamed: boolean): Generator<void, void> {
    const { map } = this, { overhangPad = 0, rooftopHeadroom = 0 } = cityStreetscape(map.city) ?? {};
    const expanded = new Set(this.skip);
    const stIndex = streetIndex(map.city);
    const hasBagHouseboats = hasAmsterdamStreetAssets() && !!stIndex && stIndex.tiles.size > 0;
    if (stIndex) this.streetApplied = true;
    if (hasBagHouseboats) this.bagHouseboats = true;
    for (let i = 0; i < map.buildings.length; i++) {
      if (i && i % CHUNK === 0) yield;
      const b = map.buildings[i]!;
      if (hasBagHouseboats && b.use === "houseboat") {
        expanded.add(b.index);
        continue;
      }
      if (!b.name || b.hidden || b.partOf !== undefined || expanded.has(b.index)) continue;
      const extra = mapLandmark(map, b)?.skip?.(map, b);
      if (extra) for (const idx of extra) expanded.add(idx);
    }
    if (expanded.size > this.skip.size) this.skip = expanded;
    yield;
    const buildings = housesOf(map);
    for (let at = 0; at < buildings.length; at += CHUNK) {
      for (const building of buildings.slice(at, at + CHUNK)) {
        const house = this.drawsHouse(building), block = this.drawsBlock(building);
        if (!house && !block) continue;
        if (house) {
          const key = this.key(HOUSE_TILE, building.centre);
          if (building.use === "houseboat") this.houseboatTiles.add(key);
          push(this.houses, key, building);
          // The part that draws a landmark's whole model makes room in its tile for all of it.
          const whole = landmarkOwner(this.map, building, this.outlineOf(building));
          const lm = whole && drawsLandmark(building, whole) ? mapLandmark(this.map, whole) : undefined;
          const [l, r, n, f] = lm && whole ? (lm.bounds?.(this.map, whole) ?? whole.box) : building.box;
          const pad = lm ? 1.5 : building.use === "houseboat" ? Math.max(overhangPad, HULL_REACH) : overhangPad;
          const roof = building.use === "houseboat" ? houseboatPrism(building, map.city)[1]
            : GROUND_Y + (lm ? this.top : Math.max(building.top, building.base + .4) + rooftopHeadroom);
          this.houseTops.set(key, Math.max(this.houseTops.get(key) ?? 0, roof));
          grow(this.houseBoxes, key, pad ? [l - pad, r + pad, n - pad, f + pad] : [l, r, n, f]);
        }
        if (block) {
          const key = this.key(GROUND_TILE, building.centre), rings = blockRings(building);
          push(this.blocks, key, building);
          this.blockRings.set(building.index, rings);
          grow(this.blockBoxes, key, boxOf(rings[0] ?? []));
        }
      }
      yield;
    }
    const ground = (box: Box): GroundItems => this.groundSlot(box);
    if (map.hasTerrain) {
      // Stream DEM terrain per 192-unit ground tile so no single tile builds the entire city's heightfield.
      const [bl, br, bn, bf] = map.bounds;
      const cols = Math.max(1, Math.ceil(this.width / GROUND_TILE)), rows = Math.max(1, Math.ceil(this.depth / GROUND_TILE));
      for (let row = 0; row < rows; row++) {
        const tn = Math.max(bn, this.near + row * GROUND_TILE), tf = Math.min(bf, this.near + (row + 1) * GROUND_TILE);
        if (tf <= tn) continue;
        for (let col = 0; col < cols; col++) {
          const tl = Math.max(bl, this.left + col * GROUND_TILE), tr = Math.min(br, this.left + (col + 1) * GROUND_TILE);
          if (tr <= tl) continue;
          const tileBox: Box = [tl, tr, tn, tf], key = this.keyAt(GROUND_TILE, col, row);
          grow(this.groundBoxes, key, tileBox);
          let items = this.ground.get(key);
          if (!items) this.ground.set(key, (items = { outline: false, water: [], cover: [], yardPatches: [], ways: [], rails: [], junctions: [], trees: [] }));
          items.terrainBox = tileBox;
        }
      }
    } else if (map.outline.length >= 3) ground(boxOf(map.outline)).outline = true;
    // Quays reach a little past the water's edge.
    map.water.forEach((rings, i) => ground(boxOf(rings[0] ?? [], 0.5)).water.push(i));
    const onLand = coversFollowLand(map);
    if (onLand) for (const items of this.ground.values()) items.coversOnLand = true;
    for (let i = 0; i < map.cover.length; i++) {
      const cover = map.cover[i]!;
      if (onLand) {
        const [cl, cr, cn, cf] = cover.box, reach: Box = [cl - COVER_REACH, cr + COVER_REACH, cn - COVER_REACH, cf + COVER_REACH];
        for (const items of this.ground.values()) if (items.terrainBox && boxesOverlap(items.terrainBox, reach)) items.cover.push(i);
      } else ground([...cover.box] as Box).cover.push(i);
      const [l, r, n, f] = cover.box;
      for (let x = Math.floor(l / COVER_CELL); x <= Math.floor(r / COVER_CELL); x++)
        for (let z = Math.floor(n / COVER_CELL); z <= Math.floor(f / COVER_CELL); z++) push(this.covers, x + "/" + z, cover);
      if (i % 500 === 499) yield;
    }
    yield;
    // Ways and rails reach past their middle line by half their width and their sidewalks.
    for (let i = 0; i < map.ways.length; i++) {
      const way = map.ways[i]!;
      if (way.points.length >= 2) ground(boxOf(way.points, 5)).ways.push(i);
      if (i % 1500 === 1499) yield;
    }
    map.rails.forEach((rail, i) => { if (rail.points.length >= 2) ground(boxOf(rail.points, 1.5)).rails.push(i); });
    yield;
    cityRailElevation(map);
    yield;
    // A junction's corners reach a carriageway and its sidewalk past the point.
    const junctions = yield* junctionsInSteps(map.ways, groundPalette(map.city), map.city, this.coverAt, stIndex?.waySurfaces);
    for (const junction of junctions) ground(boxOf([junction.at], 6)).junctions.push(junction);
    yield;
    // A crown reaches 1.7 units round its trunk.
    for (let i = 0; i < map.trees.length; i++) {
      const tree = map.trees[i]!;
      const key = this.key(HOUSE_TILE, tree);
      push(this.trees, key, i);
      grow(this.houseBoxes, key, boxOf([tree], 2));
      ground(boxOf([tree], 0.5)).trees.push(i);
      if (i % 2000 === 1999) yield;
    }
    const yards = yardsOf(map);
    if (yards) {
      for (let i = 0; i < yards.patches.length; i++) {
        ground([...yards.patches[i]!.box] as Box).yardPatches.push(i);
        if (i % 400 === 399) yield;
      }
      for (let i = 0; i < yards.sheds.length; i++) {
        const s = yards.sheds[i]!, key = this.key(HOUSE_TILE, s.centre);
        push(this.yardSheds, key, i);
        grow(this.houseBoxes, key, [s.box[0] - 0.15, s.box[1] + 0.15, s.box[2] - 0.15, s.box[3] + 0.15]);
        this.houseTops.set(key, Math.max(this.houseTops.get(key) ?? 0, GROUND_Y + s.height));
        if (i % 400 === 399) yield;
      }
      for (let i = 0; i < yards.dividers.length; i++) {
        const d = yards.dividers[i]!, key = this.key(DETAIL_TILE, [(d.box[0] + d.box[1]) * 0.5, (d.box[2] + d.box[3]) * 0.5]);
        push(this.yardDividers, key, i);
        grow(this.yardDetailBoxes, key, [d.box[0] - 0.25, d.box[1] + 0.25, d.box[2] - 0.25, d.box[3] + 0.25]);
        if (i % 400 === 399) yield;
      }
      for (let i = 0; i < yards.shrubs.length; i++) {
        const sh = yards.shrubs[i]!, key = this.key(DETAIL_TILE, sh.at);
        push(this.yardShrubs, key, i);
        grow(this.yardDetailBoxes, key, boxOf([sh.at], sh.radius * 1.4));
        if (i % 400 === 399) yield;
      }
      for (let i = 0; i < yards.props.length; i++) {
        const pr = yards.props[i]!, key = this.key(DETAIL_TILE, pr.at);
        push(this.yardProps, key, i);
        grow(this.yardDetailBoxes, key, boxOf([pr.at], 1.2));
        if (i % 400 === 399) yield;
      }
    }
    const idx = streetDataEnabled(map.city) ? streetIndex(map.city) : undefined;
    if (idx) this.expandStreetBoxes(idx);
    yield;
    this.red = yield* nightWindowFrontsInSteps(map);
    this.screens = yield* screenFrontsInSteps(map);
    yield;
    const detail = new DetailIndex(map, true);
    detail.junctionCores = junctionCores(junctions, cityRoadNorms(map.city).kerbRadiusU);
    detail.wayWidths = new GroundWidths(map);
    yield;
    yield* detail.filing();
    this.detail = detail;
    yield;
    yield* detail.roadSteps();
    yield;
    yield* detail.quaySteps();
    yield;
    // Streets with cart ruts end their own raised walks (raisedSidewalkRuns).
    const palette = groundPalette(map.city);
    if (palette.raisedSidewalks && !palette.clinker.cartGauge) {
      const roads = yield* roadCoverInSteps(map, detail, junctions, palette, this.coverAt);
      for (const items of this.ground.values()) items.roads = roads;
      yield;
    }
    if (!streamed) this.light = yield* bakeLightInSteps(map, this.red);
  }
}

