// A city's surveyed roof faces put on its decoded map (packages/registry/cities/<id>/roofs.json, on demand for the
// Detailed look): the same map with real roofs on its buildings. The map itself stays as it is, so homes, paths and
// the other looks never depend on them. A building mapped in parts stands whole under its real roof, for its parts
// often cover only a piece of it; of the parts only those that rise out of that roof stay (a spire, a dome). The
// buildings the map lacks stand after its own.
import { orientedBox } from "../../../shared/layout/index.ts";
import type { MapBox, MapBuilding } from "./city-map-buildings.ts";
import { croppedMapInfo } from "./city-map-crop.ts";
import type { CityMap } from "./city-map-data.ts";
import { fittedRoof } from "./city-map-fitted-roof.ts";
import { boxOf, pointInRing } from "./city-map-plane.ts";
import { readRoofModel, REGION_STEP, roofRange, shoelace, type CityRoofsFile, type RoofModel, type RoofPaint } from "./city-map-roof-model.ts";
import type { Point2 } from "./street-path-types.ts";

export interface RealRoofsFile extends CityRoofsFile {
  /** The step the planes' slopes are written in. */
  slope: number;
  /** Each piece's cover and colour, in the order of the pieces (`roofPaint` reads one; 0: none known). */
  paint: number[];
  /** Buildings and parts without surveyed faces that stay as mapped (a spire, a dome, a house the survey lacks), the
   *  cover of each, and those of them that end in a point. */
  kept: number[];
  keptPaint: number[];
  pointed: number[];
  /** Courtyards of the map the survey shows built over: building and ring, pair by pair. */
  filled: number[];
  /** Mapped roofs and upper storeys with nothing under them: the height each now starts at (building and height, pair by
   *  pair, in REGION_STEPs), the posts it stands on (x, z and height, in REGION_STEPs), and those the survey shows nothing of. */
  floors?: number[];
  posts?: number[];
  gone?: number[];
  /** The buildings the map lacks: each one's rings, delta-coded in REGION_STEPs. Their roofs follow the others'. */
  extra: number[][][];
}

/** A cover and colour packed as cover, red, green and blue: 3, 6, 6 and 6 bits, the light of each colour as its root
 *  so dark roofs keep their steps. */
export const packRoofPaint = (cover: number, rgb: readonly number[]): number =>
  rgb.reduce((packed, value) => packed * 64 + Math.round(Math.sqrt(Math.min(1, Math.max(0, value))) * 63), cover);
export const roofPaint = (packed: number): RoofPaint =>
  ({ cover: packed >> 18, color: [((packed >> 12 & 63) / 63) ** 2, ((packed >> 6 & 63) / 63) ** 2, ((packed & 63) / 63) ** 2] });

// Reads the file's roofs one after another, each piece in its paint, with what most of the roof is laid with.
function roofReader(file: RealRoofsFile): (box: MapBox) => { model: RoofModel; cover?: RoofPaint } {
  const paints = new Map<number, RoofPaint>();
  let at = 0, piece = 0;
  return ([l, r, n, f]) => {
    const [model, next] = readRoofModel(file.data, at, { u: [1, 0], v: [0, 1], lo: [l, n], hi: [r, f] }, file.slope), shares = new Map<RoofPaint, number>();
    at = next;
    for (const own of model.pieces) {
      const packed = file.paint[piece++];
      if (!packed) continue;
      own.paint = paints.get(packed) ?? roofPaint(packed);
      paints.set(packed, own.paint);
      shares.set(own.paint, (shares.get(own.paint) ?? 0) + Math.abs(shoelace(own.region ?? [])));
    }
    const [most] = [...shares].sort((a, b) => b[1] - a[1]);
    return { model, ...(most && { cover: most[0] }) };
  };
}

// Half a post's width (units).
const POST = 0.07;

const ringsOf = (lattice: readonly (readonly number[])[]): Point2[][] => lattice.map((ring) => {
  const out: Point2[] = [];
  for (let i = 0, x = 0, z = 0; i + 1 < ring.length; i += 2) out.push([(x += ring[i]!) * REGION_STEP, (z += ring[i + 1]!) * REGION_STEP]);
  return out;
});

/** `map` with the real roofs of `file` on its buildings. */
export function withRealRoofs(map: CityMap, file: RealRoofsFile): CityMap {
  const source = croppedMapInfo(map)?.buildingSourceIndex, here = source && new Map(source.map((from, to) => [from, to]));
  const local = (index: number): number => here ? here.get(index) ?? -1 : index;
  const kept = new Map(file.kept.map((index, i) => [local(index), file.keptPaint[i] ?? 0])), pointed = new Set(file.pointed.map(local));
  const buildings = [...map.buildings], read = roofReader(file), filled = new Map<number, Set<number>>();
  for (let i = 0; i + 1 < file.filled.length; i += 2) filled.set(local(file.filled[i]!), (filled.get(local(file.filled[i]!)) ?? new Set()).add(file.filled[i + 1]!));
  for (const [index, packed] of kept) {
    const known = map.buildings[index];
    if (known) buildings[index] = { ...known, ...(packed && { cover: roofPaint(packed) }), ...(pointed.has(index) && { roof: "pyramidal" }) };
  }
  let from = 0;
  for (const step of file.buildings) {
    from += step;
    // Its numbers are read whether or not a crop keeps it: the next building's start where they end.
    const known = map.buildings[local(from)], { model, cover } = read(known?.box ?? [0, 0, 0, 0]);
    if (!known) continue;
    const closed = filled.get(known.index), building: MapBuilding = { ...known, ...(cover && { cover }),
      ...(closed && { rings: known.rings.filter((_ring, i) => !closed.has(i)) }) };
    // Drawn whole, not by its parts.
    delete building.outline;
    building.roofModel = fittedRoof(model, building);
    buildings[building.index] = building;
    for (const index of building.parts ?? []) {
      const part = map.buildings[index];
      if (part && !kept.has(index)) buildings[index] = { ...part, hidden: true };
    }
  }
  const floors = file.floors ?? [], posts = file.posts ?? [];
  for (let i = 0; i + 1 < floors.length; i += 2) {
    const known = buildings[local(floors[i]!)];
    if (known) buildings[known.index] = { ...known, base: floors[i + 1]! * REGION_STEP };
  }
  for (const known of (file.gone ?? []).map((index) => buildings[local(index)])) if (known) buildings[known.index] = { ...known, hidden: true };
  const lacked: MapBuilding[] = [];
  for (const lattice of file.extra) {
    const rings = ringsOf(lattice), outer = rings[0]!, box = boxOf(outer), { model, cover } = read(box);
    const { u, v, lo, hi } = orientedBox(outer), a = (lo[0] + hi[0]) / 2, b = (lo[1] + hi[1]) / 2, centre: Point2 = [a * u[0] + b * v[0], a * u[1] + b * v[1]];
    if (!pointInRing(centre, map.outline)) continue;
    const building: MapBuilding = { index: buildings.length, rings, use: "works", roof: "flat", top: 0, base: 0, year: 0,
      centre, box, ...(cover && { cover }) };
    building.roofModel = fittedRoof(model, building);
    building.top = roofRange(building.roofModel, rings)[1];
    buildings.push(building);
    lacked.push(building);
  }
  for (let i = 0; i + 2 < posts.length; i += 3) {
    const centre: Point2 = [posts[i]! * REGION_STEP, posts[i + 1]! * REGION_STEP], [x, z] = centre;
    if (!pointInRing(centre, map.outline)) continue;
    const ring: Point2[] = [[x - POST, z - POST], [x + POST, z - POST], [x + POST, z + POST], [x - POST, z + POST]];
    const post: MapBuilding = { index: buildings.length, rings: [ring], use: "works", roof: "flat", top: posts[i + 2]! * REGION_STEP, base: 0, year: 0, centre, box: boxOf(ring) };
    buildings.push(post);
    lacked.push(post);
  }
  const buildingsNear = (x: number, z: number, reach = 0): MapBuilding[] => [
    ...map.buildingsNear(x, z, reach).map((b) => buildings[b.index]!).filter((b) => !b.hidden),
    ...lacked.filter(({ box: [l, r, n, f] }) => l <= x + reach && r >= x - reach && n <= z + reach && f >= z - reach),
  ];
  // Everything else of the map is read through to it.
  return Object.create(map, { buildings: { value: buildings, enumerable: true }, buildingsNear: { value: buildingsNear, enumerable: true } }) as CityMap;
}
