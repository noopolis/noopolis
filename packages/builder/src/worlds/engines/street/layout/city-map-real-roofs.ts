// A city's surveyed roof faces put on its decoded map (packages/registry/cities/<id>/roofs.json, on demand for the
// Detailed look): the same map with real roofs on its buildings. The map itself stays as it is, so homes, paths and
// the other looks never depend on them. A building mapped in parts stands whole under its real roof, for its parts
// often cover only a piece of it; of the parts only those that rise out of that roof stay (a spire, a dome). The
// buildings the map lacks stand after its own.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { orientedBox } from "../../../shared/layout/index.ts";
import { TOWER_MADE, type MapBox, type MapBuilding, type TowerLevel } from "./city-map-buildings.ts";
import { croppedMapInfo, keepCrop } from "./city-map-crop.ts";
import type { CityMap, MapFurniture } from "./city-map-data.ts";
import { heldRoof } from "./city-map-fitted-roof.ts";
import { boxOf, pointInRing } from "./city-map-plane.ts";
import { keepRoofRange, readRoofModel, REGION_STEP, roofRange, shoelace, type RealRoofsFile, type RoofFrame, type RoofModel, type RoofPaint } from "./city-map-roof-model.ts";
import { RANGE_STEP, TOWER_STEP } from "./city-map-roof-parts.ts";
import type { Point2 } from "./street-path-types.ts";
import { Front, OLD_NEWER } from "./surveyed-fronts.ts";

/** A cover and colour packed as cover, red, green and blue: 3, 6, 6 and 6 bits, the light of each colour as its root
 *  so dark roofs keep their steps. */
export const packRoofPaint = (cover: number, rgb: readonly number[]): number =>
  rgb.reduce((packed, value) => packed * 64 + Math.round(Math.sqrt(Math.min(1, Math.max(0, value))) * 63), cover);
export const roofPaint = (packed: number): RoofPaint =>
  ({ cover: packed >> 18, color: [((packed >> 12 & 63) / 63) ** 2, ((packed >> 6 & 63) / 63) ** 2, ((packed & 63) / 63) ** 2] });

// Reads the file's roofs one after another: where each stands in its numbers, its range and what most of it is laid with.
interface ReadRoof { base: number; read: () => RoofModel; cover?: RoofPaint; range?: [number, number] }
function roofReader(file: RealRoofsFile): (box: MapBox) => ReadRoof {
  const paints = new Map<number, RoofPaint>();
  let at = 0, piece = 0, roof = 0;
  return ([l, r, n, f]) => {
    const start = at, first = piece, frame: RoofFrame = { u: [1, 0], v: [0, 1], lo: [l, n], hi: [r, f] };
    const laid = (model: RoofModel): RoofModel => {
      model.pieces.forEach((own, i) => {
        const packed = file.paint[first + i];
        if (!packed) return;
        own.paint = paints.get(packed) ?? roofPaint(packed);
        paints.set(packed, own.paint);
      });
      return model;
    };
    const [model, next] = readRoofModel(file.data, start, frame, file.slope), shares = new Map<RoofPaint, number>();
    [at, piece] = [next, first + model.pieces.length];
    for (const { paint, region } of laid(model).pieces) if (paint) shares.set(paint, (shares.get(paint) ?? 0) + Math.abs(shoelace(region ?? [])));
    const [most] = [...shares].sort((a, b) => b[1] - a[1]);
    const low = file.ranges?.[roof * 2], high = file.ranges?.[roof++ * 2 + 1];
    return { base: model.base, read: () => laid(readRoofModel(file.data, start, frame, file.slope)[0]), ...(most && { cover: most[0] }),
      ...(low !== undefined && high !== undefined && { range: [low * RANGE_STEP, high * RANGE_STEP] }) };
  };
}

// A wall's colour from 0xRRGGBB.
const wallPaint = (color: number): readonly [number, number, number] => [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];

// Half a post's width (units).
const POST = 0.07;

const ringsOf = (lattice: readonly (readonly number[])[]): Point2[][] => lattice.map((ring) => {
  const out: Point2[] = [];
  for (let i = 0, x = 0, z = 0; i + 1 < ring.length; i += 2) out.push([(x += ring[i]!) * REGION_STEP, (z += ring[i + 1]!) * REGION_STEP]);
  return out;
});

/** A ring without the corners that lie within half a metre of the line between the two beside them. */
const straightened = (ring: readonly Point2[]): Point2[] => ring.filter(([x, z], i) => {
  const [ax, az] = ring.at(i - 1)!, [bx, bz] = ring[(i + 1) % ring.length]!;
  return Math.abs((bx - ax) * (z - az) - (bz - az) * (x - ax)) > 0.2 * Math.hypot(bx - ax, bz - az);
});

// A building under the roof read for it.
function putUnder(building: MapBuilding, { read, base, range }: ReadRoof): RoofModel {
  const roof = building.roofModel = heldRoof(read, base, building);
  if (range) keepRoofRange(roof, building.rings, range);
  return roof;
}

/** `map` with the real roofs of `file` on its buildings. */
export const withRealRoofs = (map: CityMap, file: RealRoofsFile): CityMap => finishSteps(withRealRoofsInSteps(map, file));

// The nearest house to a building the map lacks: such a building wears a front of the same kind.
const HOUSE_NEAR = 30;
function houseBeside(map: CityMap, [l, r, n, f]: MapBox, [x, z]: Point2): MapBuilding | undefined {
  let best: MapBuilding | undefined, least = Infinity;
  for (const b of map.buildingsNear(x, z, HOUSE_NEAR)) {
    if (b.partOf !== undefined || !["house", "shop", "civic"].includes(b.use)) continue;
    const away = Math.hypot(Math.max(0, b.box[0] - r, l - b.box[1]), Math.max(0, b.box[2] - f, n - b.box[3]));
    if (away < least) [best, least] = [b, away];
  }
  return best;
}

// How many roofs a step reads.
const STEP_ROOFS = 60;

/** The same, some roofs a step. */
export function* withRealRoofsInSteps(map: CityMap, file: RealRoofsFile): WorkSteps<CityMap> {
  const source = croppedMapInfo(map)?.buildingSourceIndex, here = source && new Map(source.map((from, to) => [from, to]));
  const local = (index: number): number => here ? here.get(index) ?? -1 : index;
  const kept = new Map(file.kept.map((index, i) => [local(index), file.keptPaint[i] ?? 0])), pointed = new Set(file.pointed.map(local));
  const buildings = [...map.buildings], roofOf = roofReader(file), filled = new Map<number, Set<number>>();
  for (let i = 0; i + 1 < file.filled.length; i += 2) filled.set(local(file.filled[i]!), (filled.get(local(file.filled[i]!)) ?? new Set()).add(file.filled[i + 1]!));
  for (const [index, packed] of kept) {
    const known = map.buildings[index];
    if (known) buildings[index] = { ...known, ...(packed && { cover: roofPaint(packed) }), ...(pointed.has(index) && { roof: "pyramidal" }) };
  }
  yield;
  let from = 0, read = 0;
  for (const step of file.buildings) {
    from += step;
    if (++read % STEP_ROOFS === 0) yield;
    // Its numbers are read whether or not a crop keeps it: the next building's start where they end.
    const known = map.buildings[local(from)], roof = roofOf(known?.box ?? [0, 0, 0, 0]), { cover } = roof;
    if (!known) continue;
    const closed = filled.get(known.index), building: MapBuilding = { ...known, ...(cover && { cover }),
      ...(closed && { rings: known.rings.filter((_ring, i) => !closed.has(i)) }) };
    // The map takes a building site for a ruin. With a surveyed roof the house is built and wears a front as its neighbour does.
    if (known.use === "ruin") building.use = houseBeside(map, known.box, known.centre)?.use ?? "civic";
    // Drawn whole, not by its parts.
    delete building.outline;
    putUnder(building, roof);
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
  const { kinds, houses } = file.oldFronts ?? { kinds: [], houses: "" }, fronts = file.fronts ?? [];
  for (let i = 0; i < houses.length; i++) {
    const kind = kinds[houses.charCodeAt(i) - 49], known = kind === undefined ? undefined : buildings[local(i)];
    if (known) buildings[known.index] = { ...known, ...(kind! < 0 ? { front: kind === OLD_NEWER ? Front.plain : Front.none } : { stucco: kind! }) };
  }
  for (let i = 0; i + 1 < fronts.length; i += 2) {
    const known = buildings[local(fronts[i]!)];
    if (known) buildings[known.index] = { ...known, front: fronts[i + 1]! };
  }
  for (let i = 0; i + 1 < (file.walls?.length ?? 0); i += 2) {
    const known = buildings[local(file.walls![i]!)];
    if (known) buildings[known.index] = { ...known, paint: wallPaint(file.walls![i + 1]!) };
  }
  for (let i = 0; i + 3 < (file.balconies?.length ?? 0); i += 4) {
    const known = buildings[local(file.balconies![i]!)], [edge, columns, floors] = file.balconies!.slice(i + 1, i + 4);
    if (known) buildings[known.index] = { ...known, balconies: [...known.balconies ?? [], { edge: edge!, columns: columns!, floors: floors! }] };
  }
  for (let i = 0; i + 3 < (file.grids?.length ?? 0); i += 4) {
    const known = buildings[local(file.grids![i]!)], [bay, ground, storey] = [1, 2, 3].map((k) => file.grids![i + k]! * TOWER_STEP);
    if (known) buildings[known.index] = { ...known, grid: { bay: bay!, ground: ground!, storey: storey! } };
  }
  for (let i = 0; i + 9 < (file.arches?.length ?? 0); i += 10) {
    const known = buildings[local(file.arches![i]!)], [ax, az, bx, bz, width, spring, crown, base, top] = file.arches!.slice(i + 1, i + 10).map((n) => n * TOWER_STEP);
    if (!known) continue;
    // Its roof is flat at the height of the photo: from the air the ground beside it blurs with it. Its windows stand in one
    // row over the whole front.
    const over: MapBuilding = { ...known, rings: known.rings.map(straightened), roof: "flat", base: base!, top: top!, arch: { mouths: [[ax!, az!], [bx!, bz!]], width: width!, spring: spring!, crown: crown! } };
    delete over.roofModel;
    buildings[known.index] = over;
  }
  for (const [index, ...stages] of file.towers ?? []) {
    const known = buildings[local(index!)], tower: TowerLevel[] = [];
    if (!known) continue;
    for (let i = 0; i + 2 < stages.length; i += 3) tower.push({ height: stages[i]! * TOWER_STEP, half: stages[i + 1]! * TOWER_STEP, made: TOWER_MADE[stages[i + 2]!] ?? "stone" });
    buildings[known.index] = { ...known, roof: "dome", tower };
  }
  for (const known of (file.gone ?? []).map((index) => buildings[local(index)])) if (known) buildings[known.index] = { ...known, hidden: true };
  const lacked: MapBuilding[] = [];
  const gates = new Map<number, [number, number]>();
  for (let i = 0; i + 2 < (file.gates?.length ?? 0); i += 3) gates.set(file.gates![i]!, [local(file.gates![i + 1]!), file.gates![i + 2]! * REGION_STEP]);
  for (const [i, lattice] of file.extra.entries()) {
    const rings = ringsOf(lattice), outer = rings[0]!, box = boxOf(outer), roof = roofOf(box), { cover } = roof;
    if (i % STEP_ROOFS === 0) yield;
    const { u, v, lo, hi } = orientedBox(outer), a = (lo[0] + hi[0]) / 2, b = (lo[1] + hi[1]) / 2, centre: Point2 = [a * u[0] + b * v[0], a * u[1] + b * v[1]];
    if (!pointInRing(centre, map.outline)) continue;
    const like = houseBeside(map, box, centre);
    const building: MapBuilding = { index: buildings.length, rings, use: like?.use ?? "works", roof: "flat", top: 0, base: 0, year: like?.year ?? 0,
      centre, box, ...(cover && { cover }), ...(file.extraWalls && { paint: wallPaint(file.extraWalls[i]!) }),
      ...(file.oldFronts && { front: Front.none }) };
    building.top = roofRange(putUnder(building, roof), rings)[1];
    const gate = gates.get(i), house = gate && buildings[gate[0]];
    if (gate && !house) continue;
    if (house) {
      // Part of its house: its walls are the house's, and it goes away with it.
      Object.assign(building, { use: house.use, year: house.year, base: gate![1], partOf: house.index });
      buildings[house.index] = { ...house, parts: [...house.parts ?? [], building.index] };
    }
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
  // A house that now stands whole where its parts left the ground open takes the bollards that stood there.
  const covered = ({ kind, at }: MapFurniture): boolean => kind === "bollard" && map.buildingsNear(...at).map((b) => buildings[b.index]!).some((b) =>
    !!b.roofModel && !b.base && !b.hidden && !!b.parts?.length && pointInRing(at, b.rings[0] ?? []));
  // Everything else of the map is read through to it.
  return keepCrop(map, Object.create(map, { buildings: { value: buildings, enumerable: true }, buildingsNear: { value: buildingsNear, enumerable: true },
    furniture: { value: map.furniture.filter((item) => !covered(item)), enumerable: true } }) as CityMap);
}
