// Generic cropping of any decoded CityMap to a declared area polygon: keeps buildings, landmarks, water, land cover,
// ways, rails, canals, barriers, trees, stops and furniture strictly inside the polygon with dense building indices
// and a fresh spatial grid, so nothing outside the piece is drawn, simulated or routed. No new OSM bake is needed.
import type { MapArea } from "@noopolis/model";
import { areaRing } from "./city-map-area.ts";
import {
  boxesOverlap, clipLine, clipPolygonPieces, isConvexRing, orientRing, pointInBox, signedArea,
} from "./city-map-clip.ts";
import {
  boxOf, cityMap, type CityMap, type MapBarrier, type MapBox, type MapBuilding, type MapCanal, type MapCover,
  type MapFurniture, type MapRail, type MapRings, type MapStop, type MapWay,
} from "./city-map-data.ts";
import { pointInRing, ringCentre } from "./city-map-plane.ts";
import { cityById } from "./city-registry.ts";
import type { Point2 } from "./street-path-types.ts";

const CELL = 24;
const cellKey = (i: number, j: number): number => (i + 4096) * 8192 + j + 4096;
const MIN_CLIPPED_AREA = 0.5;

export interface CroppedMapMeta {
  readonly cropped: true;
  readonly areaRatio: number;
  readonly parentMap: CityMap;
  readonly outline: readonly Point2[];
  readonly railSourceIndex: readonly number[];
  readonly buildingSourceIndex: readonly number[];
  readonly treeSourceIndex: readonly number[];
}

const croppedMeta = new WeakMap<CityMap, CroppedMapMeta>();
const cropCache = new WeakMap<CityMap, Map<string, CityMap>>();

/** Returns cropping metadata when `map` is a cropped sub-area of a city's map, or undefined for a full city map. */
export const croppedMapInfo = (map: CityMap): CroppedMapMeta | undefined => croppedMeta.get(map);

/** Marks `copy`, the same area with other houses, as cropped like `map`. */
export function keepCrop(map: CityMap, copy: CityMap): CityMap {
  const meta = croppedMeta.get(map);
  if (meta) croppedMeta.set(copy, meta);
  return copy;
}

/** Stable cache key for a cropping MapArea, or empty string when the area does not crop the map. */
export function mapAreaCropKey(area: MapArea | undefined): string {
  if (!area?.crop) return "";
  if ("area" in area) return "area:" + area.area;
  return "poly:" + area.polygon.map(([lat, lon]) => `${lat},${lon}`).join(";");
}

function clipRingsGroup(rings: MapRings, outline: readonly Point2[], convex: boolean): MapRings[] {
  const outer = rings[0];
  if (!outer || outer.length < 3) return [];
  const holes = rings.slice(1).flatMap((hole) =>
    hole.length >= 3 ? clipPolygonPieces(orientRing(hole, true), outline, convex) : [],
  );
  const out: MapRings[] = [];
  for (const piece of clipPolygonPieces(orientRing(outer, true), outline, convex)) {
    if (piece.length < 3 || Math.abs(signedArea(piece)) < MIN_CLIPPED_AREA) continue;
    const keptHoles = holes
      .filter((hole) => hole.length >= 3 && pointInRing(ringCentre(hole), piece))
      .map((hole) => orientRing(hole, false));
    out.push([orientRing(piece, true), ...keptHoles]);
  }
  return out;
}

/** Produces a cropped CityMap containing only geometry inside `clipRing` with remapped dense building indices. */
export function cropCityMap(fullMap: CityMap, clipRing: readonly Point2[]): CityMap {
  const outline = orientRing(clipRing, true);
  const convex = isConvexRing(outline);
  const bounds = boxOf(outline);

  // Keep every visible top-level building whose entire outer footprint lies inside the clip polygon, together with
  // all its parts, so no building overhangs the cropped land edge into the void.
  const keptTop = new Set<number>();
  for (const b of fullMap.buildings) {
    if (b.hidden || b.partOf !== undefined) continue;
    const outer = b.rings[0];
    if (!outer || outer.length < 3) continue;
    if (!boxesOverlap(b.box, bounds)) continue;
    if (outer.every((p) => pointInBox(p, bounds) && pointInRing(p, outline))) keptTop.add(b.index);
  }
  const indexMap = new Map<number, number>();
  const keptOrig: MapBuilding[] = [];
  const buildingSourceIndex: number[] = [];
  for (const b of fullMap.buildings) {
    if (b.hidden) continue;
    const keep = b.partOf === undefined ? keptTop.has(b.index) : keptTop.has(b.partOf);
    if (!keep) continue;
    indexMap.set(b.index, keptOrig.length);
    keptOrig.push(b);
    buildingSourceIndex.push(b.index);
  }
  const buildings: MapBuilding[] = keptOrig.map((b, newIndex) => {
    const next: MapBuilding = { ...b, index: newIndex };
    if (b.partOf !== undefined) {
      const mapped = indexMap.get(b.partOf);
      if (mapped !== undefined) next.partOf = mapped;
    }
    if (b.parts !== undefined) {
      next.parts = b.parts.map((partIdx) => indexMap.get(partIdx)).filter((idx): idx is number => idx !== undefined);
    }
    return next;
  });

  // Fresh compact spatial grid for buildingsNear over the cropped buildings only.
  const grid = new Map<number, MapBuilding[]>();
  for (const building of buildings) {
    const [l, r, n, f] = building.box;
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++) {
      for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) {
        const key = cellKey(i, j);
        const list = grid.get(key);
        if (list) list.push(building);
        else grid.set(key, [building]);
      }
    }
  }
  const stamps = new Uint32Array(buildings.length);
  let stamp = 0;
  const inBox = ([l, r, n, f]: MapBox): MapBuilding[] => {
    const found: MapBuilding[] = [];
    stamp++;
    for (let i = Math.floor(l / CELL); i <= Math.floor(r / CELL); i++) {
      for (let j = Math.floor(n / CELL); j <= Math.floor(f / CELL); j++) {
        for (const building of grid.get(cellKey(i, j)) ?? []) {
          const box = building.box;
          if (stamps[building.index] === stamp || box[0] > r || box[1] < l || box[2] > f || box[3] < n) continue;
          stamps[building.index] = stamp;
          found.push(building);
        }
      }
    }
    return found;
  };

  const water: MapRings[] = [];
  for (const rings of fullMap.water) {
    const outer = rings[0];
    if (!outer?.length || !boxesOverlap(boxOf(outer), bounds)) continue;
    water.push(...clipRingsGroup(rings, outline, convex));
  }

  const cover: MapCover[] = [];
  for (const c of fullMap.cover) {
    if (!boxesOverlap(c.box, bounds)) continue;
    for (const rings of clipRingsGroup(c.rings, outline, convex)) {
      cover.push({ kind: c.kind, ...(c.name && { name: c.name }), rings, box: boxOf(rings[0] ?? []) });
    }
  }

  const ways: MapWay[] = [];
  for (const way of fullMap.ways) {
    if (way.points.length < 2 || !boxesOverlap(boxOf(way.points), bounds)) continue;
    for (const run of clipLine(way.points, outline, convex)) {
      ways.push({ ...way, points: run });
    }
  }

  const rails: MapRail[] = [];
  const railSourceIndex: number[] = [];
  for (let i = 0; i < fullMap.rails.length; i++) {
    const rail = fullMap.rails[i]!;
    if (rail.points.length < 2 || !boxesOverlap(boxOf(rail.points), bounds)) continue;
    for (const run of clipLine(rail.points, outline, convex)) {
      rails.push({ ...rail, points: run });
      railSourceIndex.push(i);
    }
  }

  const canals: MapCanal[] = [];
  for (const canal of fullMap.canals) {
    if (canal.points.length < 2 || !boxesOverlap(boxOf(canal.points), bounds)) continue;
    for (const run of clipLine(canal.points, outline, convex)) {
      canals.push({ ...(canal.name && { name: canal.name }), points: run });
    }
  }

  const barriers: MapBarrier[] = [];
  for (const barrier of fullMap.barriers) {
    if (barrier.points.length < 2 || !boxesOverlap(boxOf(barrier.points), bounds)) continue;
    for (const run of clipLine(barrier.points, outline, convex)) {
      barriers.push({ kind: barrier.kind, points: run });
    }
  }

  const kept = fullMap.trees.flatMap((p, i) => pointInBox(p, bounds) && pointInRing(p, outline) ? [i] : []);
  const trees: Point2[] = kept.map((i) => fullMap.trees[i]!);
  const { treeKinds, treeHeights } = fullMap;
  const stops: MapStop[] = fullMap.stops.filter((s) => pointInBox(s.at, bounds) && pointInRing(s.at, outline));
  const furniture: MapFurniture[] = fullMap.furniture.filter((f) => pointInBox(f.at, bounds) && pointInRing(f.at, outline));

  const cropped = {
    city: fullMap.city,
    attribution: fullMap.attribution,
    bounds,
    outline,
    buildings,
    water,
    cover,
    ways,
    rails,
    canals,
    trees,
    stops,
    furniture,
    barriers,
    buildingsNear: (x: number, z: number, reach = 0) => inBox([x - reach, x + reach, z - reach, z + reach]),
  };

  const plateaus = fullMap.terrainPlateaus.filter((p) => boxesOverlap(p.box, bounds));
  Object.defineProperties(cropped, {
    hasTerrain: { value: fullMap.hasTerrain, enumerable: false },
    maxGroundOffset: { value: fullMap.maxGroundOffset, enumerable: false },
    groundOffset: { value: fullMap.groundOffset, enumerable: false },
    groundNormal: { value: fullMap.groundNormal, enumerable: false },
    terrainPlateaus: { value: plateaus, enumerable: false },
    ...(treeKinds && treeHeights && {
      treeKinds: { value: kept.map((i) => treeKinds[i]!), enumerable: false }, treeHeights: { value: kept.map((i) => treeHeights[i]!), enumerable: false },
    }),
  });

  const fullArea = Math.max(1, Math.abs(signedArea(fullMap.outline)));
  const cropArea = Math.abs(signedArea(outline));
  const result = cropped as CityMap;
  croppedMeta.set(result, {
    cropped: true,
    areaRatio: Math.max(0.01, Math.min(1, cropArea / fullArea)),
    parentMap: fullMap,
    outline,
    railSourceIndex,
    buildingSourceIndex,
    treeSourceIndex: kept,
  });
  return result;
}

/** Returns a city's decoded map, cropped to `mapArea` when `mapArea.crop` is true (cached per decoded map). */
export function cityMapFor(cityId: string, mapArea?: MapArea): CityMap {
  const full = cityMap(cityId);
  // A paged city's working map already holds only the pages its area needs, and its view streams the rest.
  const key = cityById(cityId).definition.map.pages ? "" : mapAreaCropKey(mapArea);
  if (!key || !mapArea) return full;
  let byKey = cropCache.get(full);
  if (!byKey) cropCache.set(full, (byKey = new Map()));
  let cached = byKey.get(key);
  if (!cached) {
    const ring = areaRing(cityById(cityId), mapArea);
    cached = cropCityMap(full, ring);
    byKey.set(key, cached);
  }
  return cached;
}
