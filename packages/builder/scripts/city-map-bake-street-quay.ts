// Stands what lies between the houses and the water of one canal quay in the tiles the street bake wrote: stone strips,
// steps at the drawn doors, benches, pots, shrubs, bicycles, charging posts and a parking machine. How many of each
// comes from counts on the city's street photos and from the steps and landings of the BGT (gebouwinstallatie).
// Usage: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-street-quay.ts [repoRoot]
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { cityMap, loadCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { GROUND_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { onWater } from "../src/worlds/engines/street/layout/city-bridge-arches.ts";
import { decodeStreetIndex, decodeStreetTile, STREET_ASSET_KINDS, type CityStreetIndexFile, type CityStreetTileFile, type StreetAssetKind } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { carPointClearanceM, createWaySurfaceQuery } from "../src/worlds/engines/street/layout/street-car-geometry.ts";
import { BodyGrid, boxBody, placedBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";
import { groundHeights } from "../src/worlds/engines/street/three/street-ground-heights.ts";
import { drawnProp } from "./city-map-bake-street-bikes.ts";
import { fixedStreetProps, loadStreetModels, streetTiles } from "./city-map-bake-street-fixed.ts";
import { KIND_TO_CAR_ID, STOEP_M, STREET_CAR_SPECS } from "../src/worlds/shared/three/index.ts";
import { sweptByVehicles } from "./city-map-bake-street-paths.ts";
import { canalBays, parkInBays } from "./city-map-bake-street-bays.ts";
import { frontDoors, type FrontWall } from "./city-map-bake-street-doors.ts";

// The stretch: from A to B in map units, houses on its left. Along (s) and across (t, to the water) are metres.
const A = [-132, 477] as const, B = [-30, 500] as const, LONG_M = 200;
const far = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / far, uz = (B[1] - A[1]) / far, HEADING = Math.atan2(uz, ux);
const at = (s: number, t: number): [number, number] => [A[0] + (ux * s - uz * t) / CITY_UNIT, A[1] + (uz * s + ux * t) / CITY_UNIT];
const along = (x: number, z: number): [number, number] => [((x - A[0]) * ux + (z - A[1]) * uz) * CITY_UNIT, ((z - A[1]) * ux - (x - A[0]) * uz) * CITY_UNIT];

// Counted on ten street photos over 117 m, for the 200 m of the stretch.
const COUNTS = { planters: 15, benches: 7, wallBikes: 10, quayBikes: 32 } as const;
// The BGT's flights of steps, and the reach of its landings, in metres along the stretch.
const FLIGHTS = [9.3, 19.1, 24.9, 37.5, 42.4, 50.6, 58.8, 62.3, 67, 70.7, 101.3, 115, 118.4, 134.8, 138.3, 144.2, 148.5, 153, 154.2, 160.5, 180, 188] as const;
const STRIP = [[7, 29], [38, 44], [50, 111], [111, 125], [128, 143.5], [144, 175.5]] as const, STRIP_EDGE = -3.72;
// Seen on the photos beside the lamps and at the kerb: charging posts and the parking machine. A gate opens at GATE.
const POSTS: readonly (readonly [StreetAssetKind, s: number, t: number])[] = [["quay-charger", 91.9, 3.5], ["quay-charger", 172.9, 3.5], ["quay-parking-machine", 112.9, 3.1]];
const GATE = [125.4, 128.6] as const, WALKWAY = -3.7, HOUSE_AIR = 0.06, AIR_M = 0.03;

const cityDir = join(resolve(process.argv[2] || "."), "packages/registry/cities/amsterdam");
await loadCityMap("amsterdam");
const map = cityMap("amsterdam");
await loadStreetModels();
const tiles = streetTiles(map), heightAt = groundHeights(tiles), ways = createWaySurfaceQuery(map), { all: moving } = sweptByVehicles(amsterdamSociety(), 0.02);
const index = decodeStreetIndex(JSON.parse(await readFile(join(cityDir, "street.json"), "utf8")) as CityStreetIndexFile);
const [left, top] = index.origin, cm = (v: number): number => Math.round(v * CITY_UNIT * 100);

type Open = { file: { -readonly [K in keyof CityStreetTileFile]: number[][] } };
const lampsAt: [number, number][] = [], open = new Map<string, Open>(), bodies = new BodyGrid();
// The other bank lies 30 m away: its lamps and parked cars belong to the picture too.
const near = (x: number, z: number): boolean => { const [s, t] = along(x, z); return s > -12 && s < LONG_M + 12 && t > -14 && t < 42; };
const onStretch = (x: number, z: number): boolean => { const [s] = along(x, z); return near(x, z) && s > 0 && s < LONG_M; };
const keyAt = (x: number, z: number): [number, number] => [Math.floor((x - left) / index.tileSize), Math.floor((z - top) / index.tileSize)];
for (let s = -8; s <= LONG_M + 8; s += 4) for (const t of [-6, 0, 6, 28, 34]) {
  const [c, r] = keyAt(...at(s, t)), key = `${c}_${r}`;
  if (open.has(key)) continue;
  const file = JSON.parse(await readFile(join(cityDir, "street", `${key}.json`), "utf8").catch(() => "{}")) as Open["file"];
  open.set(key, { file });
  const tile = decodeStreetTile(file, index.origin, index.tileSize, c, r, index.unit);
  // The register's bays replace the cars of the stretch, and its lamps become the old canal lantern.
  file.c = (file.c ?? []).filter((_, i) => !onStretch(...(tile.cars[i]!.at as [number, number])));
  tile.furniture.forEach((item, i) => {
    const place = item.at as [number, number];
    if (!near(...place)) return;
    if (item.kind === "street-lamp") { lampsAt.push(place); if (onStretch(...place)) file.f![i]![0] = STREET_ASSET_KINDS.indexOf("quay-lantern"); }
    bodies.add(placedBody(drawnProp(map, item, "furniture")));
  });
  for (const { at: place, yaw } of tile.cars) if (!onStretch(...(place as [number, number]))) bodies.add(boxBody(place as [number, number], Math.atan2(Math.cos(yaw), -Math.sin(yaw)), 4.95, 1.95, 0.2, 1.8));
}
const lamps = lampsAt.map(([x, z]) => along(x, z));
const fixed = fixedStreetProps(map, tiles);
for (const prop of [...fixed.props, ...fixed.railings]) if (near(prop.at[0], prop.at[2])) bodies.add(placedBody(prop));
for (const [x, z] of map.trees) if (near(x, z)) bodies.add(boxBody([x, z], 0, 0.7, 0.7, 0, 3));

const roll = (() => { let state = 20261222; return (): number => (state = (state * 48271) % 2147483647) / 2147483647; })();
const cityFile = JSON.parse(await readFile(join(cityDir, "city.json"), "utf8")) as { map: { origin: [number, number] } };
const bays = (await canalBays(resolve(process.argv[2] || "."), ["Prinsengracht"], cityFile.map.origin)).filter((bay) => onStretch(bay.x, bay.z));
const parked = parkInBays(bays, { map, heightAt, lamps: lampsAt, taken: (body) => !!bodies.meets(body, 0.3) || !!moving.meets(body) }, roll);
for (const { kind, x, z, yaw, y, body } of parked) {
  const [c, r] = keyAt(x, z);
  (open.get(`${c}_${r}`)!.file.c ??= []).push([STREET_ASSET_KINDS.indexOf(kind), cm(x - left - c * index.tileSize), cm(z - top - r * index.tileSize), Math.round(yaw * 1000), Math.round((y - GROUND_Y) * CITY_UNIT * 1000)]);
  bodies.add(body);
}
const here = (list: readonly { x: number; z: number }[]): number => list.filter(({ x, z }) => along(x, z)[1] < 14).length;
console.log(`bays ${bays.length}, cars ${parked.length}; on this bank ${here(bays)} and ${here(parked)}`);
/** Whether the middle of a bicycle lies closer than 32 cm to a parked car. */
const byCar = (x: number, z: number): boolean => parked.some((car) => {
  const { lengthM, widthM } = STREET_CAR_SPECS[KIND_TO_CAR_ID[car.kind]!];
  return carPointClearanceM(car.x, car.z, car.yaw, lengthM, widthM, x, z, CITY_UNIT) < 0.32;
});
// A bicycle that stood in a bay with a car makes room for it.
for (const [key, { file }] of open) {
  const [c = 0, r = 0] = key.split("_").map(Number), { bikes } = decodeStreetTile(file, index.origin, index.tileSize, c, r, index.unit);
  file.k = (file.k ?? []).filter((_, i) => {
    if (!near(...(bikes[i]!.at as [number, number]))) return true;
    const body = placedBody(drawnProp(map, bikes[i]!, "bikes"));
    if (bodies.meets(body) || byCar(...(bikes[i]!.at as [number, number]))) return false;
    bodies.add(body);
    return true;
  });
}

/** Stands one thing if its whole body has room. `turn` is its heading from the line of the quay, `floor` the height it stands at, else the ground's. */
function stand(kind: StreetAssetKind, s: number, t: number, turn = 0, floor?: number, solid = true): boolean {
  const [x, z] = at(s, t), ground = floor ?? heightAt(x, z), group = kind.startsWith("bike-") ? "bikes" as const : "furniture" as const;
  if (ground === undefined || onWater(map, x, z)) return false;
  if (group === "bikes" && byCar(x, z)) return false;
  // Both wheels of a bicycle stand on one level.
  const c0 = Math.cos(turn), s0 = Math.sin(turn);
  if (group === "bikes" && floor === undefined && (kind === "bike-cargo" ? [-0.8, 0.89] : [-0.56, 0.56]).some((l) => Math.abs((heightAt(...at(s + c0 * l, t + s0 * l)) ?? -9) - ground) * CITY_UNIT > 0.015)) return false;
  const [c, r] = keyAt(x, z), { file } = open.get(`${c}_${r}`)!, field = group === "bikes" ? "k" : "f";
  const row = [STREET_ASSET_KINDS.indexOf(kind), cm(x - left - c * index.tileSize), cm(z - top - r * index.tileSize), Math.round((HEADING + turn) * 1000), Math.round((ground - GROUND_Y) * CITY_UNIT * 1000)];
  if (solid) {
    const body = placedBody(drawnProp(map, decodeStreetTile({ [field]: [row] }, index.origin, index.tileSize, c, r, index.unit)[group][0]!, group));
    if (bodies.meets(body, AIR_M) || moving.meets(body)) return false;
    for (const b of body.boxes) for (const [i, j] of [[-1, -1], [-1, 1], [1, 1], [1, -1]] as const) {
      const bx = b.x + b.hx * i, bz = b.z + b.hz * j, px = (body.x + bx * body.c - bz * body.s) / CITY_UNIT, pz = (body.z + bx * body.s + bz * body.c) / CITY_UNIT, [ps, pt] = along(px, pz);
      if (onWater(map, px, pz) || ways.onDrivableRoad(px, pz) || ways.onCycleway(px, pz) || (pt > WALKWAY && pt < 0) || (pt < 0 && ps > GATE[0] && ps < GATE[1])) return false;
    }
    bodies.add(body);
  }
  (file[field] ??= []).push(row);
  return true;
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)]!;
const walls = frontDoors(tiles, along, LONG_M), doors = walls.flatMap((w) => w.doors.map((s) => ({ s, wall: w })));
const wallAt = (s: number): FrontWall | undefined => walls.find((w) => s >= w.s0 && s <= w.s1), line = (w: FrontWall, s: number): number => w.t0 + (w.t1 - w.t0) * (s - w.s0) / (w.s1 - w.s0);
const deep = (w: FrontWall | undefined): w is FrontWall => !!w && Math.max(w.t0, w.t1) < -4.6;
const slabs: { s: number; top: number }[] = [];
/** The top of the stone strip where it lies all the way from s - half to s + half on one level. */
const footing = (s: number, half: number): number | undefined => {
  const tops = [-half, 0, half].map((d) => slabs.find((p) => Math.abs(s + d - p.s) <= 1)?.top);
  return tops.every((v) => v !== undefined && Math.abs(v - tops[0]!) < 0.004) ? tops[1] : undefined;
};
const count: Record<string, number> = {};
const tally = (name: string, done: boolean): boolean => { if (done) count[name] = (count[name] ?? 0) + 1; return done; };

for (const [a, b] of STRIP) for (let s = a + 1; s <= b - 0.99; s += 2) if (deep(wallAt(s - 0.95)) || deep(wallAt(s + 0.95))) {
  if (tally("stoep", stand("quay-stoep", s, STRIP_EDGE, 0, undefined, false))) slabs.push({ s, top: heightAt(...at(s, STRIP_EDGE))! + STOEP_M / CITY_UNIT });
}
for (const [kind, s, t] of POSTS) tally(kind, stand(kind, s, t));

// Each flight goes to the nearest drawn door of its house front that has none yet.
const taken = new Set<number>();
for (const flight of FLIGHTS) {
  for (const { s, wall } of [...doors].sort((p, q) => Math.abs(p.s - flight) - Math.abs(q.s - flight))) {
    if (Math.abs(s - flight) > 9) break;
    if (taken.has(s) || !deep(wall)) continue;
    const t = line(wall, s), kinds: StreetAssetKind[] = roll() < 0.5 ? ["quay-steps-left", "quay-steps-right", "quay-steps-front"] : ["quay-steps-right", "quay-steps-left", "quay-steps-front"];
    if (kinds.some((kind) => tally("steps", stand(kind, s, t, 0, footing(s, 0.6))))) { taken.add(s); break; }
  }
}

/** Fills the free places before the walls, never before a door. */
function alongWall(name: string, want: number, half: number, put: (s: number, t: number, floor: number) => boolean): void {
  for (let tries = 0; tries < 1500 && (count[name] ?? 0) < want; tries++) {
    const s = 1 + roll() * (LONG_M - 2), wall = wallAt(s), floor = footing(s, half);
    if (floor === undefined || !deep(wall) || wallAt(s - half) === undefined || wallAt(s + half) === undefined || doors.some((d) => Math.abs(d.s - s) < half + 0.6)) continue;
    const t = Math.max(line(wall, s), ...[-half, half].map((d) => line(wallAt(s + d)!, s + d)));
    if (t < -4.55) tally(name, put(s, t + HOUSE_AIR, floor));
  }
}
alongWall("benches", COUNTS.benches, 0.8, (s, t, floor) => stand(roll() < 0.7 ? "quay-bench" : "quay-bench-teak", s, t, 0, floor));
alongWall("planters", COUNTS.planters, 0.75, (s, t, floor) => stand(pick(["quay-pots", "quay-pots", "quay-tubs", "quay-shrub"] as const), s, t, 0, floor));
const BIKES = ["bike-omafiets", "bike-omafiets", "bike-vintage", "bike-omafiets-green", "bike-road", "bike-omafiets-red", "bike-vintage-blue", "bike-road-cream"] as const;
alongWall("wall bikes", COUNTS.wallBikes, 1, (s, t, floor) => {
  const kind = (count["wall bikes"] ?? 0) % 3 === 1 ? "bike-cargo" as const : pick(BIKES), turn = (roll() - 0.5) * 0.08 + (roll() < 0.5 ? Math.PI : 0);
  return [0.32, 0.4, 0.48].some((off) => stand(kind, s, t + off, turn, floor));
});

// On the water side they stand in groups at the lamps and trees, nose to the canal.
const anchors = [...map.trees.map((p) => along(p[0], p[1])), ...lamps].filter(([s, t]) => s > 2 && s < LONG_M - 2 && t > 1 && t < 5);
for (let round = 0; round < 12 && (count["quay bikes"] ?? 0) < COUNTS.quayBikes; round++) for (const [s, t] of anchors) {
  if ((count["quay bikes"] ?? 0) >= COUNTS.quayBikes) break;
  if (roll() < 0.45) continue;
  const side = roll() < 0.5 ? -1 : 1, slant = (roll() - 0.5) * 0.7, turn = Math.PI / 2 + slant + (roll() < 0.4 ? Math.PI : 0);
  for (const off of [0.75, 1.3, 1.85, 2.4]) if (tally("quay bikes", stand(roll() < 0.06 ? "bike-cargo" : pick(BIKES), s + side * off, t + 0.2 + roll() * 0.5, turn))) break;
}

for (const [key, { file }] of open) if (index.tiles.has(key)) await writeFile(join(cityDir, "street", `${key}.json`), JSON.stringify(file));
console.log(JSON.stringify(count));
