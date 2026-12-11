// Turns a city's open data (city.json `map.imports`) into OpenStreetMap-shaped elements the bake reads beside its
// download, so a city whose buildings or street trees OpenStreetMap barely maps still gets them from a real survey.
// Pure: records in, elements out. city-map-import.ts does the downloads and files.
import type { CityMapImport } from "@noopolis/model";
import type { ShapeRecord } from "./city-map-shapefile.ts";
import { ringArea, unionTouching, type Ring } from "./city-map-union.ts";

export interface LatLon { lat: number; lon: number }
export type ImportedElement =
  | { type: "way"; id: number; nodes: number[]; geometry: LatLon[]; tags: Record<string, string> }
  | { type: "relation"; id: number; tags: Record<string, string>; members: { type: "way"; ref: number; role: string; geometry: LatLon[] }[] }
  | { type: "node"; id: number; lat: number; lon: number; tags: Record<string, string> };

/** Metres east and north of `origin`, and back: enough for joining walls and testing what OSM already maps. */
export function localMetres([lat0, lon0]: readonly [number, number]): { to: (lon: number, lat: number) => [number, number]; from: (p: readonly [number, number]) => LatLon } {
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180), ky = 110_574;
  return {
    to: (lon, lat) => [(lon - lon0) * kx, (lat - lat0) * ky],
    from: ([x, y]) => ({ lat: lat0 + y / ky, lon: lon0 + x / kx }),
  };
}

const STOREY_M = 2.9;
// A volume smaller than this is a shed, a stair head or a sliver between surveys, not a building to draw.
const MIN_AREA_M2 = 8;
// A piece narrower than this on average (twice its area over its perimeter) is a party wall's width of survey, which
// the map's tenth-of-a-unit grid would fold into a ring that crosses itself.
const MIN_WIDTH_M = 1.6;
const perimeter = (ring: Ring): number => ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]!; return sum + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
/** The storey band a volume joins its lot's neighbours in: one and two storeys apart (a casa chorizo's rooms and its
 *  upper room), then 3-4, 5-7, 8-11 and 12 up, so a tower keeps its step back but not every survey sliver. */
export const storeyBand = (storeys: number): number => storeys <= 2 ? storeys : storeys <= 4 ? 3 : storeys <= 7 ? 5 : storeys <= 11 ? 8 : 12;

/** Building elements: each lot's touching volumes of one storey band joined into one outline at the tallest height. */
export function importBuildings(records: readonly ShapeRecord[], spec: Extract<CityMapImport, { kind: "buildings" }>,
  frame: ReturnType<typeof localMetres>, skip: (centre: readonly [number, number]) => boolean, firstId: number): ImportedElement[] {
  const groups = new Map<string, { rings: Ring[]; height: number }>();
  records.forEach((record, index) => {
    const height = Number.parseFloat(record.fields[spec.height] ?? "");
    if (!(height > 0)) return;
    const storeys = Math.max(1, Math.round(height / STOREY_M));
    const key = (spec.lot ? record.fields[spec.lot] ?? "" : "") + "|" + (spec.lot ? storeyBand(storeys) : index);
    const group = groups.get(key) ?? { rings: [], height: 0 };
    // Shapefiles wind outer rings clockwise; each part here is a volume's own outline.
    for (const ring of record.rings) if (ringArea(ring) < 0 || record.rings.length === 1) group.rings.push(ring.map(([lon, lat]) => frame.to(lon, lat)));
    group.height = Math.max(group.height, height);
    groups.set(key, group);
  });
  const out: ImportedElement[] = [];
  let id = firstId;
  const closedRing = (ring: Ring): LatLon[] => [...ring, ring[0]!].map(frame.from);
  for (const [, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    for (const piece of unionTouching(group.rings, 0.05)) {
      const area = ringArea(piece.outer);
      if (area < MIN_AREA_M2 || 2 * area / perimeter(piece.outer) < MIN_WIDTH_M || skip(centreOf(piece.outer))) continue;
      const tags = { building: "yes", height: group.height.toFixed(1), "building:levels": String(Math.max(1, Math.round(group.height / STOREY_M))), source: spec.attribution };
      if (piece.holes.length) {
        out.push({ type: "relation", id: id--, tags: { ...tags, type: "multipolygon" }, members: [
          { type: "way", ref: id--, role: "outer", geometry: closedRing(piece.outer) },
          ...piece.holes.map((hole) => ({ type: "way" as const, ref: id--, role: "inner", geometry: closedRing(hole) })),
        ] });
      } else {
        const nodes = piece.outer.map(() => id--);
        out.push({ type: "way", id: id--, nodes: [...nodes, nodes[0]!], geometry: closedRing(piece.outer), tags });
      }
    }
  }
  return out;
}

/** Tree nodes from CSV rows, leaving out rows without a position and trees OSM maps already (`skip`). */
export function importTrees(rows: Iterable<Record<string, string>>, spec: Extract<CityMapImport, { kind: "trees" }>,
  frame: ReturnType<typeof localMetres>, within: (lon: number, lat: number) => boolean,
  skip: (at: readonly [number, number]) => boolean, firstId: number): ImportedElement[] {
  const out: ImportedElement[] = [];
  let id = firstId;
  for (const row of rows) {
    const lon = Number.parseFloat(row[spec.lon] ?? ""), lat = Number.parseFloat(row[spec.lat] ?? "");
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || !within(lon, lat) || skip(frame.to(lon, lat))) continue;
    const species = spec.species ? row[spec.species] : undefined;
    out.push({ type: "node", id: id--, lat, lon, tags: { natural: "tree", ...(species && { species }), source: spec.attribution } });
  }
  return out;
}

export function centreOf(ring: Ring): [number, number] {
  // The centroid of the area, which lies inside the deep, narrow lots this is used on.
  let a = 0, x = 0, y = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!, [x2, y2] = ring[(i + 1) % ring.length]!, c = x1 * y2 - x2 * y1;
    a += c; x += (x1 + x2) * c; y += (y1 + y2) * c;
  }
  return a ? [x / (3 * a), y / (3 * a)] : ring[0]!;
}

/** A point lookup over rings (OSM's own buildings), by a coarse grid of their boxes. */
export function ringIndex(rings: readonly Ring[], cell = 50): (p: readonly [number, number]) => boolean {
  const grid = new Map<string, Ring[]>();
  for (const ring of rings) {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    for (let gx = Math.floor(Math.min(...xs) / cell); gx <= Math.floor(Math.max(...xs) / cell); gx++)
      for (let gy = Math.floor(Math.min(...ys) / cell); gy <= Math.floor(Math.max(...ys) / cell); gy++)
        grid.set(gx + "," + gy, [...(grid.get(gx + "," + gy) ?? []), ring]);
  }
  return ([x, y]) => (grid.get(Math.floor(x / cell) + "," + Math.floor(y / cell)) ?? []).some((ring) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  });
}

/** Whether a point lies within `gap` metres of any of `points`. */
export function nearIndex(points: readonly (readonly [number, number])[], gap: number): (p: readonly [number, number]) => boolean {
  const grid = new Map<string, (readonly [number, number])[]>();
  for (const p of points) {
    const k = Math.floor(p[0] / gap) + "," + Math.floor(p[1] / gap);
    grid.set(k, [...(grid.get(k) ?? []), p]);
  }
  return ([x, y]) => {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (const q of grid.get((Math.floor(x / gap) + dx) + "," + (Math.floor(y / gap) + dy)) ?? [])
        if (Math.hypot(q[0] - x, q[1] - y) < gap) return true;
    return false;
  };
}
