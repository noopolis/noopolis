// The debug probe's reading of a real city's map (core/world-debug.ts): the map building, tree, street piece or
// street furniture at a ground point, and the backdrop tile that draws it.
import type { WorldProbe, WorldVec } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { mapBuildingIndex, mapBuildingTitle } from "../layout/city-map-visit.ts";
import { HOUSE_TILE, GROUND_TILE } from "../three/city-backdrop-index.ts";

type Flat = readonly number[];
const near = (a: Flat, x: number, z: number): number => Math.hypot((a[0] ?? 0) - x, (a[1] ?? 0) - z);

// How far a segment from a to b passes from (x, z).
function segmentDistance(a: Flat, b: Flat, x: number, z: number): number {
  const ax = a[0] ?? 0, az = a[1] ?? 0, dx = (b[0] ?? 0) - ax, dz = (b[1] ?? 0) - az, length = dx * dx + dz * dz;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length)) : 0;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

// The backdrop tiles a ground point falls in: the 96-unit house tile and the 192-unit ground tile.
export function mapTile(map: CityMap, x: number, z: number): string {
  const [left = 0, , nearEdge = 0] = map.bounds;
  const cell = (size: number): string => Math.floor((x - left) / size) + "," + Math.floor((z - nearEdge) / size);
  return "map backdrop, house tile " + cell(HOUSE_TILE) + ", ground tile " + cell(GROUND_TILE);
}

export function mapBuildingProbe(map: CityMap, id: string): WorldProbe | null {
  const b = map.buildings[mapBuildingIndex(id) ?? -1];
  if (!b) return null;
  const [x = 0, z = 0] = b.centre;
  return { kind: "building", id, name: mapBuildingTitle(map, b), at: [x, b.top, z], layer: mapTile(map, x, z),
    look: { use: b.use, roof: b.roof, year: b.year, top: Math.round(b.top * 100) / 100, base: Math.round(b.base * 100) / 100 } };
}

// The small map thing nearest a ground point: street furniture within a unit, a tree within its crown, a mapped way
// within its width.
export function mapThingAt(map: CityMap, ground: WorldVec): WorldProbe | null {
  const [x, , z] = ground;
  const best: { probe?: WorldProbe; distance: number } = { distance: 1 };
  const offer = (distance: number, reach: number, probe: () => WorldProbe): void => {
    if (distance <= reach && distance / reach <= best.distance) Object.assign(best, { probe: probe(), distance: distance / reach });
  };
  map.furniture.forEach((item, i) => offer(near(item.at, x, z), 0.8, () => ({ kind: "street", id: "furniture/" + i, name: item.kind,
    at: [item.at[0] ?? 0, 0, item.at[1] ?? 0], look: { kind: item.kind } })));
  map.trees.forEach((tree, i) => offer(near(tree, x, z), 2.2, () => ({ kind: "tree", id: "tree/" + i, name: map.treeKinds?.[i] ?? "tree",
    at: [tree[0] ?? 0, 0, tree[1] ?? 0], look: { kind: map.treeKinds?.[i] ?? "unknown", height: map.treeHeights?.[i] ?? 0 } })));
  map.ways.forEach((way, i) => {
    let distance = Infinity;
    for (let k = 1; k < way.points.length; k++) distance = Math.min(distance, segmentDistance(way.points[k - 1] ?? [], way.points[k] ?? [], x, z));
    offer(distance, Math.max(1.2, (way.width ?? 0) / 2), () => ({ kind: "street", id: "way/" + i, name: way.name ?? way.kind, at: [x, 0, z],
      look: { kind: way.kind, layer: way.layer, lanes: way.lanes ?? 0, width: way.width ?? 0 } }));
  });
  return best.probe ? { ...best.probe, layer: mapTile(map, x, z) } : null;
}

// Where a map id (`map/`, `tree/`, `way/`, `furniture/`) stands, for finding it again.
export function mapThingNamed(map: CityMap, id: string): WorldProbe | null {
  if (id.startsWith("map/")) return mapBuildingProbe(map, id);
  const [kind, index] = id.split("/"), i = Number(index);
  const at = kind === "tree" ? map.trees[i] : kind === "furniture" ? map.furniture[i]?.at : kind === "way" ? map.ways[i]?.points[0] : undefined;
  return at ? mapThingAt(map, [at[0] ?? 0, 0, at[1] ?? 0]) : null;
}
