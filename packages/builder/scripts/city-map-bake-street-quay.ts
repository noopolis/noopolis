// Stands what lies between the houses and the water of the canal belt in the tiles the street bake wrote: stone strips,
// steps at the drawn doors, benches, pots, shrubs, bicycles, charging posts, parking machines and the old lanterns. How
// many of each comes from counts on the city's street photos, where they stand from its registers: steps and landings
// (BGT gebouwinstallatie), parking bays, trees and lamps. Run city-map-bake-street.ts first: this adds to its tiles.
// Usage: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-street-quay.ts [repoRoot]
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { cityProjection } from "@noopolis/model";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { cityMap, loadCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT, WAY_BRIDGE } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { GROUND_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { onWater } from "../src/worlds/engines/street/layout/city-bridge-arches.ts";
import { onBridgeDeck } from "../src/worlds/engines/street/layout/city-bridge-decks.ts";
import { decodeStreetIndex, decodeStreetTile, STREET_ASSET_KINDS, type CityStreetIndexFile, type CityStreetTileFile, type StreetAssetKind, type StreetPlacement } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { carHitsBuilding, carPointClearanceM, createWaySurfaceQuery, nearestRoad } from "../src/worlds/engines/street/layout/street-car-geometry.ts";
import { BodyGrid, boxBody, placedBody, type PlacedBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";
import { groundHeights } from "../src/worlds/engines/street/three/street-ground-heights.ts";
import { KIND_TO_CAR_ID, STOEP_M, STREET_CAR_SPECS } from "../src/worlds/shared/three/index.ts";
import { canalBays, LAMP_M, parkInBays, TREE_M } from "./city-map-bake-street-bays.ts";
import { drawnProp } from "./city-map-bake-street-bikes.ts";
import { frontDoors, houseWalls, type FrontWall } from "./city-map-bake-street-doors.ts";
import { createCarBoxIndex, createObstacleIndex, extractRings, fetchDoorSteps, projectRing, samplePolyline, SpatialGrid } from "./city-map-bake-street-fetch.ts";
import { fixedStreetProps, loadStreetModels, streetTiles } from "./city-map-bake-street-fixed.ts";
import { sweptByVehicles } from "./city-map-bake-street-paths.ts";
import { CANAL_STREETS, canalStretches, type Stretch } from "./city-map-bake-street-stretches.ts";

// Counted on ten street photos over 117 m, for 200 m of quay.
const COUNTS = { planters: 15, benches: 7, wallBikes: 10, quayBikes: 32 } as const, COUNTED_M = 200;
// The strip reaches 1.28 m from the wall, and 1.1 m stays free to walk between it and the road.
const STRIP_M = 1.28, WALK_M = 1.1, SLAB_M = 2, STOEP_DEEP_M = 1.7, HOUSE_AIR = 0.06, AIR_M = 0.03, RAIL_M = 1.9, BELT_M = 10, AROUND_M = 16, MACHINE_M = 150, CHARGER_M = 9, KERB_M = 0.35, FOOT_M = 0.27;

const repoRoot = resolve(process.argv[2] || "."), cityDir = join(repoRoot, "packages/registry/cities/amsterdam");
await loadCityMap("amsterdam");
const map = cityMap("amsterdam");
await loadStreetModels();
const tiles = streetTiles(map), heightAt = groundHeights(tiles), ways = createWaySurfaceQuery(map), { all: moving } = sweptByVehicles(amsterdamSociety(), 0.02);
const index = decodeStreetIndex(JSON.parse(await readFile(join(cityDir, "street.json"), "utf8")) as CityStreetIndexFile);
const { origin } = (JSON.parse(await readFile(join(cityDir, "city.json"), "utf8")) as { map: { origin: [number, number] } }).map, { project } = cityProjection(origin);
const [left, top] = index.origin, cm = (v: number): number => Math.round(v * CITY_UNIT * 100);

const stretches = canalStretches(map), belt = new SpatialGrid(4), wide = new SpatialGrid(4), rails = new SpatialGrid(4), names = new Set<string>(CANAL_STREETS);
for (const way of map.ways) if (way.name && names.has(way.name) && !(way.flags & WAY_BRIDGE)) samplePolyline(way.points, 1, belt);
for (const rail of map.rails) samplePolyline(rail.points, 0.5, rails);
const onBelt = (x: number, z: number): boolean => belt.near(x, z, BELT_M / CITY_UNIT);
for (const way of map.ways) if (way.name && names.has(way.name)) samplePolyline(way.points, 1, wide);
const around = (x: number, z: number): boolean => wide.near(x, z, AROUND_M / CITY_UNIT);
const barred = (x: number, z: number): boolean => onWater(map, x, z) || onBridgeDeck(map, x, z) || rails.near(x, z, RAIL_M / CITY_UNIT);

/** The corners of every part of a body, on the map. */
const cornersOf = (body: PlacedBody): [number, number][] => body.boxes.flatMap((b) => ([[-1, -1], [-1, 1], [1, 1], [1, -1]] as const).map(([i, j]): [number, number] => {
  const x = b.x + b.hx * i, z = b.z + b.hz * j;
  return [(body.x + x * body.c - z * body.s) / CITY_UNIT, (body.z + x * body.s + z * body.c) / CITY_UNIT];
}));
const inHouse = (x: number, z: number): boolean => carHitsBuilding(map.buildingsNear(x, z, 1), x, z, 0, 0.01, 0.01, 0);
/** Where a lamp of the belt stands: the drawn road is often wider than the true one, and a lamp in it moves to its kerb. */
function lampSpot(x: number, z: number): [number, number] | undefined {
  const road = nearestRoad(map, x, z), out = road && road.distance < road.half + KERB_M / CITY_UNIT ? (road.half + KERB_M / CITY_UNIT) / Math.max(road.distance, 1e-6) : 1;
  const px = road ? road.at[0] + (x - road.at[0]) * out : x, pz = road ? road.at[1] + (z - road.at[1]) * out : z;
  const foot = ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([i, j]) => [px + i * FOOT_M / CITY_UNIT, pz + j * FOOT_M / CITY_UNIT] as const);
  return foot.some((p) => barred(...p) || inHouse(...p) || ways.onDrivableRoad(...p)) ? undefined : [px, pz];
}

type TileFile = { -readonly [K in keyof CityStreetTileFile as Exclude<K, "y">]: number[][] } & Pick<CityStreetTileFile, "y">;
const lampsAt: [number, number][] = [], others: { kind: StreetAssetKind; x: number; z: number }[] = [], open = new Map<string, TileFile>(), bodies = new BodyGrid();
const keyAt = (x: number, z: number): [number, number] => [Math.floor((x - left) / index.tileSize), Math.floor((z - top) / index.tileSize)];
const decoded = (key: string, file: TileFile): ReturnType<typeof decodeStreetTile> => {
  const [c = 0, r = 0] = key.split("_").map(Number);
  return decodeStreetTile(file, index.origin, index.tileSize, c, r, index.unit);
};
const LANTERN = STREET_ASSET_KINDS.indexOf("quay-lantern"), dropped = { posts: 0, bikes: 0, cars: 0 };
for (const key of index.tiles) {
  const file = JSON.parse(await readFile(join(cityDir, "street", `${key}.json`), "utf8")) as TileFile, tile = decoded(key, file);
  open.set(key, file);
  // The register's bays replace the cars of the belt, and its lamps become the old canal lantern.
  file.c = (file.c ?? []).filter((_, i) => {
    const { at: place, yaw } = tile.cars[i]!, stays = !onBelt(...(place as [number, number]));
    if (stays) { others.push({ kind: tile.cars[i]!.kind, x: place[0]!, z: place[1]! }); bodies.add(boxBody(place as [number, number], Math.atan2(Math.cos(yaw), -Math.sin(yaw)), 4.95, 1.95, 0.2, 1.8)); } else dropped.cars++;
    return stays;
  });
  file.f = (file.f ?? []).filter((row, i) => {
    const { at: place, kind } = tile.furniture[i]!, [x, z] = place as [number, number], lamp = kind === "street-lamp";
    if (!around(x, z)) { if (lamp) lampsAt.push([x, z]); return true; }
    const spot = lamp ? lampSpot(x, z) : barred(x, z) ? undefined : [x, z] as [number, number], ground = spot && heightAt(...spot);
    if (!spot || ground === undefined) { dropped.posts++; return false; }
    if (!lamp) return true;
    lampsAt.push(spot);
    // It stays in the tile that names it, also where the kerb lies just beyond that tile's edge.
    const [c = 0, r = 0] = key.split("_").map(Number);
    row.splice(0, 5, onBelt(...spot) ? LANTERN : row[0]!, cm(spot[0] - left - c * index.tileSize), cm(spot[1] - top - r * index.tileSize), row[3]!, Math.round((ground - GROUND_Y) * CITY_UNIT * 1000));
    return true;
  });
  for (const item of decoded(key, { f: file.f }).furniture) bodies.add(placedBody(drawnProp(map, item, "furniture")));
}
const fixed = fixedStreetProps(map, tiles);
for (const prop of [...fixed.props, ...fixed.railings]) bodies.add(placedBody(prop));
for (const place of map.trees) bodies.add(boxBody(place, 0, 0.7, 0.7, 0, 3));

const roll = (() => { let state = 20261222; return (): number => (state = (state * 48271) % 2147483647) / 2147483647; })();
const count: Record<string, number> = {};
const tally = (name: string, done: boolean): boolean => { if (done) count[name] = (count[name] ?? 0) + 1; return done; };
/** Files one row in the tile of its place. */
function put(field: "c" | "k" | "f", kind: StreetAssetKind, x: number, z: number, yaw: number, y: number, paint?: number): void {
  const [c, r] = keyAt(x, z), key = `${c}_${r}`;
  let file = open.get(key);
  if (!file) open.set(key, (file = {}));
  (file[field] ??= []).push([...rowOf(kind, x, z, yaw, y), ...(paint === undefined ? [] : [paint])]);
}
/** The same item as the tile will give it back, to the centimetre. */
const kept = (kind: StreetAssetKind, x: number, z: number, yaw: number, y: number): StreetPlacement => {
  const [c, r] = keyAt(x, z);
  return decodeStreetTile({ f: [rowOf(kind, x, z, yaw, y)] }, index.origin, index.tileSize, c, r, index.unit).furniture[0]!;
};
const rowOf = (kind: StreetAssetKind, x: number, z: number, yaw: number, y: number): number[] => {
  const [c, r] = keyAt(x, z);
  return [STREET_ASSET_KINDS.indexOf(kind), cm(x - left - c * index.tileSize), cm(z - top - r * index.tileSize), Math.round(yaw * 1000), Math.round((y - GROUND_Y) * CITY_UNIT * 1000)];
};

const bays = await canalBays(repoRoot, CANAL_STREETS, origin);
const posts = createObstacleIndex([...map.trees.map(([x, z]): [number, number, number] => [x, z, TREE_M]), ...[...lampsAt, ...map.furniture.map(({ at }) => at)].map(([x, z]): [number, number, number] => [x, z, LAMP_M])]);
const parked = parkInBays(bays, { map, heightAt, posts, buildings: (x, z) => map.buildingsNear(x, z, 4), others, taken: (body) => !!bodies.meets(body, 0.34) || !!moving.meets(body) }, roll);
const boxes = createCarBoxIndex();
for (const { kind, x, z, yaw, y, body, paint } of parked) {
  const { lengthM, widthM } = STREET_CAR_SPECS[KIND_TO_CAR_ID[kind]!];
  put("c", kind, x, z, yaw, y, paint); bodies.add(body); boxes.add(x, z, yaw, lengthM, widthM);
}
/** Whether a place lies closer to a parked car of the belt than `gap` metres. */
const byCar = (x: number, z: number, gap = 0.32): boolean => boxes.near(x, z).some(([cx, cz, yaw, l, w]) => carPointClearanceM(cx, cz, yaw, l, w, x, z, CITY_UNIT) < gap);
// A bicycle that stood in a bay with a car makes room for it.
for (const [key, file] of open) if (file.k) {
  const { bikes } = decoded(key, { k: file.k });
  file.k = file.k.filter((_, i) => {
    const place = bikes[i]!.at as [number, number], body = placedBody(drawnProp(map, bikes[i]!, "bikes"));
    if (around(...place) && (bodies.meets(body) || byCar(...place) || cornersOf(body).some(([x, z]) => inHouse(x, z) || !onBridgeDeck(map, x, z) && (onWater(map, x, z) || ways.onDrivableRoad(x, z))))) { dropped.bikes++; return false; }
    bodies.add(body);
    return true;
  });
}

const steps = (await fetchDoorSteps(repoRoot)).flatMap((f) => extractRings(f).map((ring) => {
  const points = projectRing(ring, project), mean = (k: 0 | 1): number => points.reduce((sum, p) => sum + p[k], 0) / points.length;
  return { x: mean(0), z: mean(1), stairs: f.properties?.["plus_type"] === "toegangstrap" };
})).filter(({ x, z }) => onBelt(x, z));
const walls = houseWalls(tiles, (x, z) => belt.near(x, z, 14 / CITY_UNIT));
const slabGrid = new SpatialGrid(4), machines: [number, number][] = [], chargers: [number, number][] = [];
const apart = (list: readonly (readonly [number, number])[], x: number, z: number, gapM: number): boolean => list.every(([px, pz]) => Math.hypot(px - x, pz - z) * CITY_UNIT >= gapM);
const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)]!;
const BIKES = ["bike-omafiets", "bike-omafiets", "bike-vintage", "bike-omafiets-green", "bike-road", "bike-omafiets-red", "bike-vintage-blue", "bike-road-cream"] as const;

// Every slab of the stone strips: the middle of its front edge, its heading and its top.
const laid: (readonly [x: number, z: number, yaw: number, top: number])[] = [];
/** The top of the strip where one lies. */
const topAt = (x: number, z: number): number | undefined => laid.find(([sx, sz, yaw]) => {
  const dx = (x - sx) * CITY_UNIT, dz = (z - sz) * CITY_UNIT, l = dx * Math.cos(yaw) + dz * Math.sin(yaw), w = dz * Math.cos(yaw) - dx * Math.sin(yaw);
  return Math.abs(l) <= SLAB_M / 2 && w <= 0 && w >= -STOEP_DEEP_M;
})?.[3];

function dress(quay: Stretch): void {
  const { at, along, longM, halfM } = quay, fronts = frontDoors(walls, quay), share = longM / COUNTED_M;
  const line = (w: FrontWall, s: number): number => w.t0 + (w.t1 - w.t0) * (s - w.s0) / (w.s1 - w.s0);
  /** The wall nearest to the road at `s`. */
  const wallAt = (s: number): FrontWall | undefined => fronts.filter((w) => s >= w.s0 && s <= w.s1).reduce<FrontWall | undefined>((a, b) => a && line(a, s) >= line(b, s) ? a : b, undefined);
  const slope = (w: FrontWall): number => Math.atan2(w.t1 - w.t0, w.s1 - w.s0), walkway = -halfM - WALK_M;
  const deep = (w: FrontWall | undefined, s: number): w is FrontWall => !!w && line(w, s) + STRIP_M <= walkway;
  /** Nothing before the houses reaches farther to the road than this. */
  const edgeAt = (s: number): number => { const w = wallAt(s); return w && deep(w, s) ? line(w, s) + STRIP_M + 0.05 : -Infinity; };

  /** Stands one thing if its whole body has room. `turn` is its heading from the line of the quay, `floor` the height it stands at, else the ground's. */
  const stand = (kind: StreetAssetKind, s: number, t: number, turn = 0, floor?: number): boolean => {
    const [x, z] = at(s, t), ground = floor ?? heightAt(x, z), bike = kind.startsWith("bike-"), yaw = quay.heading(s) + turn;
    if (ground === undefined || barred(x, z) || byCar(x, z, bike ? 0.32 : 0.42) || (bike && posts(x, z).some(([px, pz, air]) => air === TREE_M && Math.hypot(px - x, pz - z) * CITY_UNIT < 0.75))) return false;
    // Both wheels of a bicycle stand on one level.
    const item = kept(kind, x, z, yaw, ground), [ix, iz] = item.at, c0 = Math.cos(item.yaw), s0 = Math.sin(item.yaw);
    if (bike && (kind === "bike-cargo" ? [-0.8, 0.89] : [-0.56, 0.56]).some((l) => Math.abs((topAt(ix + c0 * l / CITY_UNIT, iz + s0 * l / CITY_UNIT) ?? heightAt(ix + c0 * l / CITY_UNIT, iz + s0 * l / CITY_UNIT) ?? -9) - ground) * CITY_UNIT > 0.015)) return false;
    const body = placedBody(drawnProp(map, item, bike ? "bikes" : "furniture"));
    if (bodies.meets(body, AIR_M) || moving.meets(body)) return false;
    for (const [px, pz] of cornersOf(body)) {
      const [ps, pt] = along(px, pz);
      if (barred(px, pz) || ways.onDrivableRoad(px, pz) || ways.onCycleway(px, pz) || ways.onPlatform(px, pz) || (pt < 0 && pt > edgeAt(ps)) || (!kind.startsWith("quay-steps") && inHouse(px, pz))) return false;
    }
    bodies.add(body);
    put(bike ? "k" : "f", kind, x, z, yaw, ground);
    return true;
  };

  // The stone strip lies where the city maps steps or a landing within 4 m.
  const mapped = steps.map(({ x, z, stairs }) => ({ at: along(x, z), stairs })).filter(({ at: [s, t] }) => { const w = wallAt(s); return s > 0 && s < longM && !!w && Math.abs(t - line(w, s)) < 3; });
  const slabs: { s: number; top: number }[] = [];
  let last = { s: -9, edge: 0, turn: 0 };
  for (let s = 1.2; s <= longM - 1.2; s += SLAB_M) {
    const wall = wallAt(s) ?? wallAt(s - 0.9) ?? wallAt(s + 0.9);
    if (!deep(wall, s) || !mapped.some(({ at: [m] }) => Math.abs(m - s) < 4)) continue;
    const turn = slope(wall), reach = [-0.9, 0, 0.9].flatMap((d) => { const w = wallAt(s + d); return w ? [line(w, s + d) - Math.tan(turn) * d] : []; });
    let edge = Math.max(line(wall, s), ...reach) + STRIP_M;
    const same = last.edge + Math.tan(turn) * SLAB_M;
    if (s - last.s < SLAB_M + 0.1 && Math.abs(same - edge) < 0.22) edge = same;
    const [x, z] = at(s, edge), floor = heightAt(x, z);
    const corners = [-1, 0, 1].flatMap((d) => [0, 1].map((back) => at(s + d, edge + Math.tan(turn) * d - back)));
    if (edge > walkway || floor === undefined || byCar(x, z, 0.42) || slabGrid.near(x, z, 1.7 / CITY_UNIT) && s - last.s > SLAB_M + 0.1 || corners.some(([px, pz]) => barred(px, pz) || ways.onDrivableRoad(px, pz) || ways.onCycleway(px, pz) || byCar(px, pz)
      || posts(px, pz).some(([ox, oz]) => Math.hypot(ox - px, oz - pz) * CITY_UNIT < 0.6) || Math.abs((heightAt(px, pz) ?? -9) - floor) * CITY_UNIT > 0.08)) continue;
    const yaw = quay.heading(s) + turn, back = STOEP_DEEP_M / 2 / CITY_UNIT;
    if (bodies.meets(boxBody([x + Math.sin(yaw) * back, z - Math.cos(yaw) * back], yaw, SLAB_M, STOEP_DEEP_M, floor * CITY_UNIT + 0.02, floor * CITY_UNIT + 1))) continue;
    if (corners.some(([px, pz]) => Math.abs((topAt(px, pz) ?? floor + STOEP_M / CITY_UNIT) - floor - STOEP_M / CITY_UNIT) > 0.002)) continue;
    put("f", "quay-stoep", x, z, yaw, floor);
    const slab = kept("quay-stoep", x, z, yaw, floor);
    laid.push([...slab.at, slab.yaw, floor + STOEP_M / CITY_UNIT]);
    tally("stoep", true); slabGrid.add(x, z); last = { s, edge, turn };
    slabs.push({ s, top: floor + STOEP_M / CITY_UNIT });
  }
  /** The top of the stone strip where it lies all the way from s - half to s + half on one level. */
  const footing = (s: number, half: number): number | undefined => {
    const tops = [-half, 0, half].map((d) => slabs.find((p) => Math.abs(s + d - p.s) <= SLAB_M / 2)?.top);
    return tops.every((v) => v !== undefined && Math.abs(v - tops[0]!) < 0.004) ? tops[1] : undefined;
  };

  // Each flight goes to the nearest drawn door of its house front that has none yet.
  const doors = fronts.flatMap((w) => w.doors.map((s) => ({ s, wall: w }))).filter(({ s, wall }) => wallAt(s) === wall), taken = new Set<number>();
  for (const { at: [flight], stairs } of mapped) if (stairs) for (const { s, wall } of [...doors].sort((p, q) => Math.abs(p.s - flight) - Math.abs(q.s - flight))) {
    if (Math.abs(s - flight) > 9) break;
    if (taken.has(s) || !deep(wall, s)) continue;
    const kinds: StreetAssetKind[] = roll() < 0.5 ? ["quay-steps-left", "quay-steps-right", "quay-steps-front"] : ["quay-steps-right", "quay-steps-left", "quay-steps-front"];
    if (kinds.some((kind) => tally("steps", stand(kind, s, line(wall, s), slope(wall), footing(s, 0.6))))) { taken.add(s); break; }
  }

  /** Fills the free places before the walls, never before a door. */
  const alongWall = (name: string, per: number, half: number, set: (s: number, t: number, turn: number, floor: number) => boolean): void => {
    const want = (count[name] ?? 0) + per * slabs.length * SLAB_M / COUNTED_M + roll() - 0.5;
    for (let tries = 0; tries < 1500 * share && (count[name] ?? 0) < want; tries++) {
      const s = 1 + roll() * (longM - 2), floor = footing(s, half);
      if (floor === undefined || doors.some((d) => Math.abs(d.s - s) < half + 0.6)) continue;
      const wall = wallAt(s), ends = [wallAt(s - half), wallAt(s + half)] as const;
      if (!deep(wall, s) || !ends[0] || !ends[1]) continue;
      tally(name, set(s, Math.max(line(wall, s), line(ends[0], s - half), line(ends[1], s + half)) + HOUSE_AIR, slope(wall), floor));
    }
  };
  // The photos' stretch has its strip along 0.77 of its length: the counts belong to that much strip.
  alongWall("benches", COUNTS.benches / 0.77, 0.8, (s, t, turn, floor) => stand(roll() < 0.7 ? "quay-bench" : "quay-bench-teak", s, t, turn, floor));
  alongWall("planters", COUNTS.planters / 0.77, 0.75, (s, t, turn, floor) => stand(pick(["quay-pots", "quay-pots", "quay-tubs", "quay-shrub"] as const), s, t, turn, floor));
  alongWall("wall bikes", COUNTS.wallBikes / 0.77, 1, (s, t, turn, floor) => {
    const kind = (count["wall bikes"] ?? 0) % 3 === 1 ? "bike-cargo" as const : pick(BIKES), lean = turn + (roll() - 0.5) * 0.08 + (roll() < 0.5 ? Math.PI : 0);
    return [0.32, 0.4, 0.48].some((off) => stand(kind, s, t + off, lean, floor));
  });

  // A post at each pair of charging bays, and one parking machine every 150 m, both in the nearest free place by the water.
  const nearest = (kind: StreetAssetKind, s0: number, t0: number): boolean => {
    for (let ring = 0; ring <= 12; ring++) for (const side of ring ? [1, -1] : [1]) for (const t of [t0, t0 + 0.5, t0 + 1, t0 + 1.5, t0 + 2]) if (stand(kind, s0 + side * ring * 0.4, t)) return true;
    return false;
  };
  for (const { x, z, charging } of bays) if (charging && apart(chargers, x, z, CHARGER_M)) {
    const [s, t] = along(x, z);
    if (s > 0 && s < longM && t > 0 && t < 9 && tally("chargers", nearest("quay-charger", s, halfM + 0.5))) chargers.push([x, z]);
  }
  for (let s = longM < MACHINE_M ? longM / 2 : MACHINE_M / 2; s < longM; s += MACHINE_M) {
    const [x, z] = at(s, 0);
    if (longM > 60 && apart(machines, x, z, MACHINE_M * 0.6) && tally("machines", nearest("quay-parking-machine", s, halfM + 0.5))) machines.push([x, z]);
  }

  // On the water side they stand in groups at the lamps and trees, nose to the canal.
  const anchors = [...map.trees, ...lampsAt].filter(([x, z]) => onBelt(x, z)).map(([x, z]) => along(x, z)).filter(([s, t]) => s > 1 && s < longM - 1 && t > halfM - 0.8 && t < 8);
  const wanted = (count["quay bikes"] ?? 0) + COUNTS.quayBikes * share;
  for (let round = 0; round < 12 && (count["quay bikes"] ?? 0) < wanted; round++) for (const [s, t] of anchors) {
    if ((count["quay bikes"] ?? 0) >= wanted) break;
    if (roll() < 0.45) continue;
    const side = roll() < 0.5 ? -1 : 1, slant = (roll() - 0.5) * 0.7, turn = Math.PI / 2 + slant + (roll() < 0.4 ? Math.PI : 0);
    for (const off of [0.75, 1.3, 1.85, 2.4]) if (tally("quay bikes", stand(roll() < 0.06 ? "bike-cargo" : pick(BIKES), s + side * off, t + 0.2 + roll() * 0.5, turn))) break;
  }
}
for (const quay of stretches) dress(quay);

for (const [key, file] of open) if (index.tiles.has(key)) await writeFile(join(cityDir, "street", `${key}.json`), JSON.stringify(Object.fromEntries(Object.entries(file).filter(([, rows]) => rows.length))));
const slanted = bays.filter((bay) => bay.slanted).length, inSlanted = parked.filter((car) => car.slanted).length;
console.log(`${stretches.length} stretches, ${Math.round(stretches.reduce((sum, { longM }) => sum + longM, 0))} m; bays ${bays.length}, cars ${parked.length} (slanted ${inSlanted} of ${slanted}); left out ${JSON.stringify(dropped)}; ${JSON.stringify(count)}`);
