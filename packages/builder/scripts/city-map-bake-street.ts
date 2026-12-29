// Bakes real-data Amsterdam street, boat, houseboat, parked vehicle and bicycle placements into
// packages/registry/cities/<city>/street.json (tiny index) + street/<col>_<row>.json (centimetre-quantized
// 48-unit tiles) from BAG ligplaatsen, PDOK BGT, canal quays and bridge decks.
// Usage: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-street.ts amsterdam [repoRoot]
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { canalFleet } from "../src/worlds/engines/street/layout/city-canal-boats.ts";
import { poseAt } from "../src/worlds/engines/street/layout/city-canal-routes.ts";
import { CITY_UNIT, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { onWater } from "../src/worlds/engines/street/layout/city-bridge-arches.ts";
import { onBridgeDeck } from "../src/worlds/engines/street/layout/city-bridge-decks.ts";
import {
  decodeStreetTile, encodeWaySurfaces, STREET_ASSET_KINDS, type CityStreetIndexFile, type CityStreetTileFile, type StreetAssetKind,
} from "../src/worlds/engines/street/layout/city-map-street.ts";
import {
  BUILDING_CLEAR_M, carAxes, carHitsBridge, carHitsBuilding, carHitsWater, carOnUniformSurface, carOverlapsCar,
  carPointClearanceM, createWaySurfaceQuery, freeLaneM, houseboatFullyOnWater, OBSTACLE_CLEAR_M, WATER_EDGE_MARGIN_M,
} from "../src/worlds/engines/street/layout/street-car-geometry.ts";
import { TILE as DETAIL_TILE } from "../src/worlds/engines/street/three/city-detail-index.ts";
import { quayEdges } from "../src/worlds/engines/street/three/city-quay-walls.ts";
import { BodyGrid, boxBody, placedBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";
import { groundHeights } from "../src/worlds/engines/street/three/street-ground-heights.ts";
import { GROUND_Y, WALK_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { amsterdamStreetMesh, resolveStreetCar, STREET_CAR_SPECS } from "../src/worlds/shared/three/index.ts";
import { amsterdamSociety } from "../src/simulation/cities/index.ts";
import { sweptByVehicles } from "./city-map-bake-street-paths.ts";
import { createBerths } from "./city-map-bake-street-boats.ts";
import { drawnProp, placeBikes } from "./city-map-bake-street-bikes.ts";
import { fixedStreetProps, loadStreetModels, standingSeats, streetTiles } from "./city-map-bake-street-fixed.ts";
import { mappedLand } from "./city-map-bake-street-land.ts";
import {
  createBuildingIndex, createCarBoxIndex, createObstacleIndex, extractRings, fetchAmsterdamStreetRaw, hash2d, orientedRect, projectRing, rand01, samplePolyline, SpatialGrid, type GeoFeature,
} from "./city-map-bake-street-fetch.ts";

const KIND_INDEX = new Map<StreetAssetKind, number>(STREET_ASSET_KINDS.map((k, i) => [k, i]));
const ki = (k: StreetAssetKind): number => KIND_INDEX.get(k)!;
// Realistic canal-street car mix mapped 1-to-1 to the 8 clean shared car IDs in street-car-catalog.ts.
const CAR_KINDS: readonly StreetAssetKind[] = [
  "car-hatch-a", "car-saloon-a", "car-suv-a", "car-hatch-b", "car-saloon-b",
  "car-saloon-d", "car-city-a", "van-delivery-a",
];
const PASSENGER_KINDS = CAR_KINDS.slice(0, 7), VAN_KINDS: readonly StreetAssetKind[] = ["van-delivery-a"];
const SLOOP_KINDS: readonly StreetAssetKind[] = ["boat-sloop-classic", "boat-sloop-open", "boat-open-wood"];
const PASSENGER_ENV: readonly [number, number] = [4.95, 1.92], VAN_ENV: readonly [number, number] = [5.95, 2.08];
const QUANT_PAD_M = 0.03, FREE_LANE_M = 2.2, SAME_TYPE_MIN_M = 40.2;

const repoRoot = resolve(process.argv[3] || "."), cityId = process.argv[2] || "amsterdam";
if (cityId !== "amsterdam") throw new Error("Only amsterdam is configured right now");

const cityDir = join(repoRoot, "packages/registry/cities", cityId);
const cityDef = parseCityDefinition(JSON.parse(await readFile(join(cityDir, "city.json"), "utf8")), cityId);
const mapFile = JSON.parse(await readFile(join(cityDir, "map.json"), "utf8")) as CityMapFile;
const map = decodeCityMap(cityId, { map: mapFile, settled: JSON.parse(await readFile(join(cityDir, "settled.json"), "utf8")) }, "kept");
const { project } = cityProjection(cityDef.map.origin);
await loadStreetModels();
const raw = await fetchAmsterdamStreetRaw(repoRoot), tiles = streetTiles(map), heightAt = groundHeights(tiles);
const { all: moving } = sweptByVehicles(amsterdamSociety(), 0.02), { props: fixedProps, railings } = fixedStreetProps(map, tiles);

const [xMin = 0, xMax = 0, zMin = 0, zMax = 0] = map.bounds;
const inBounds = (x: number, z: number): boolean => x >= xMin && x <= xMax && z >= zMin && z <= zMax;
const columns = Math.max(1, Math.ceil((xMax - xMin) / DETAIL_TILE));
const rows = Math.max(1, Math.ceil((zMax - zMin) / DETAIL_TILE));
const tileOf = (x: number, z: number): [number, number] => [
  Math.min(columns - 1, Math.max(0, Math.floor((x - xMin) / DETAIL_TILE))),
  Math.min(rows - 1, Math.max(0, Math.floor((z - zMin) / DETAIL_TILE))),
];
const toLocalCm = (v: number, base: number): number => Math.round((v - base) * CITY_UNIT * 100);
const qYaw = (y: number): number => Math.round(y * 1000), groundMm = (y: number): number => Math.round((y - GROUND_Y) * CITY_UNIT * 1000);

const fleet = canalFleet(map), routeGrid = new SpatialGrid(5), treeGrid = new SpatialGrid(4), railGrid = new SpatialGrid(4), furnGrid = new SpatialGrid(3), bridgeGrid = new SpatialGrid(6), stopGrid = new SpatialGrid(6);
for (const route of fleet.routes) {
  const halfBeam = route.hull.beam * 0.55;
  for (let s = 0; s < route.total; s += 1) { const p = poseAt(route, s); routeGrid.add(p.at[0], p.at[1], halfBeam); }
}
for (const [tx, tz] of map.trees) treeGrid.add(tx, tz, 0);
for (const rail of map.rails) samplePolyline(rail.points, 1.5, railGrid);
for (const f of map.furniture) furnGrid.add(f.at[0], f.at[1], 0);
for (const s of map.stops) stopGrid.add(s.at[0], s.at[1], 0);
for (const w of map.ways) if (w.bridge) samplePolyline(w.points, 2, bridgeGrid);

const wayQuery = createWaySurfaceQuery(map);
const nearbyBuildings = createBuildingIndex(map.buildings, 16);
const nearbyObstacles = createObstacleIndex([
  ...map.trees.map(([x, z]): [number, number, number] => [x, z, 0.56 + 0.36]),
  ...map.furniture.map((f): [number, number, number] => [f.at[0], f.at[1], Math.max(OBSTACLE_CLEAR_M, 0.55)]),
], 8);
function hitsObstacle(cx: number, cz: number, yaw: number, lenM: number, widM: number): boolean {
  for (const [ox, oz, reqM] of nearbyObstacles(cx, cz)) {
    if (carPointClearanceM(cx, cz, yaw, lenM, widM, ox, oz, CITY_UNIT) < reqM) return true;
  }
  return false;
}

// Per-tile output buckets keyed by "<col>_<row>".
interface TileAcc { h: number[][]; b: number[][]; c: number[][]; k: number[][]; f: number[][]; x: number[][] }
const tileMap = new Map<string, TileAcc>();
const accAt = (x: number, z: number): { acc: TileAcc; xCm: number; zCm: number } => {
  const [col, row] = tileOf(x, z);
  const key = `${col}_${row}`;
  let acc = tileMap.get(key);
  if (!acc) tileMap.set(key, (acc = { h: [], b: [], c: [], k: [], f: [], x: [] }));
  return { acc, xCm: toLocalCm(x, xMin + col * DETAIL_TILE), zCm: toLocalCm(z, zMin + row * DETAIL_TILE) };
};

// 1. REAL HOUSEBOAT BERTHS FROM BAG LIGPLAATSEN (all 4 corners strictly on water, zero OBB overlap)
let hbCount = 0;
const berthGrid = new SpatialGrid(8);
const berths = createBerths(map, fleet);
for (const feat of raw.ligplaatsen) {
  const g = feat.geometry;
  if (!g || g.type !== "Polygon") continue;
  const rect = orientedRect(projectRing((g.coordinates as number[][][])[0] ?? [], project));
  if (!rect || !inBounds(rect.cx, rect.cz)) continue;
  let lenM = rect.len * CITY_UNIT, widM = rect.wid * CITY_UNIT;
  if (lenM < 6 || lenM > 38 || widM < 2.2 || widM > 9.5) continue;
  const nx = -Math.sin(rect.yaw), nz = Math.cos(rect.yaw);
  let hx = rect.cx, hz = rect.cz, ok = false;
  for (const scale of [1, 0.92, 0.84] as const) {
    const sl = lenM * scale, sw = widM * scale;
    for (const dM of [0, 0.6, -0.6, 1.3, -1.3, 2.0, -2.0, 2.8, -2.8]) {
      const tx = rect.cx + nx * (dM / CITY_UNIT), tz = rect.cz + nz * (dM / CITY_UNIT);
      if (inBounds(tx, tz) && houseboatFullyOnWater(map, tx, tz, rect.yaw, sl + 0.3, sw + 0.3)) { hx = tx; hz = tz; lenM = sl; widM = sw; ok = true; break; }
    }
    if (ok) break;
  }
  if (!ok) continue;
  const h = hash2d(hx, hz, 101), boat = berths.houseboat(hx, hz, rect.yaw, lenM, widM, h);
  if (!boat) continue;
  const { acc, xCm, zCm } = accAt(hx, hz);
  acc.h.push([ki(boat.kind), xCm, zCm, qYaw(boat.yaw), Math.round(lenM * 100), Math.round(widM * 100), (h >>> 4) % 100 < 68 ? 1 : 0]);
  berthGrid.add(hx, hz, Math.max(lenM / CITY_UNIT * 0.50, 2.4));
  hbCount++;
}

// 2. REAL PARKED CARS & VANS FROM PDOK BGT PARKEERVLAK (one level surface, bay direction only, no 90-deg turn fallback)
let carCount = 0, carMoved = 0, carDropped = 0;
const carGrid = new SpatialGrid(3);
const placedCars = createCarBoxIndex(6);
const hitsPlacedCar = (x: number, z: number, yaw: number, l: number, w: number): boolean =>
  placedCars.near(x, z).some(([ox, oz, oy, ol, ow]) => carOverlapsCar(x, z, yaw, l, w, ox, oz, oy, ol, ow, 0.35, CITY_UNIT));
const pointHitsPlacedCar = (x: number, z: number, clearM: number): boolean =>
  placedCars.near(x, z).some(([ox, oz, oy, ol, ow]) => carPointClearanceM(ox, oz, oy, ol, ow, x, z, CITY_UNIT) < clearM);
const kindGrids = new Map<StreetAssetKind, SpatialGrid>(CAR_KINDS.map((k) => [k, new SpatialGrid(18)]));
function pickSpreadKind(px: number, pz: number, seed: number, allowVan: boolean): StreetAssetKind | null {
  const pool = allowVan ? [...VAN_KINDS, ...PASSENGER_KINDS] : PASSENGER_KINDS;
  const start = (seed >>> 10) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const cand = pool[(start + i) % pool.length]!;
    if (!kindGrids.get(cand)!.near(px, pz, SAME_TYPE_MIN_M / CITY_UNIT)) return cand;
  }
  return null;
}

const dirToCarYaw = (dx: number, dz: number): number => Math.atan2(-dx, dz);
const SHIFTS_PRIMARY: readonly [number, number][] = [
  [0, 0], [0, 0.35], [0, -0.35], [0, 0.7], [0, -0.7], [0, 1.05], [0, -1.05],
  [0.45, 0], [-0.45, 0], [0.9, 0], [-0.9, 0],
];

// The racks, benches and bins the map already draws: a car stands clear of them and of every moving vehicle, and one
// that itself stands in the way of a vehicle is left out of the street.
const { seats, inWay } = standingSeats(map, fixedProps, moving);
for (const { at: [x, z] } of inWay) { const { acc, xCm, zCm } = accAt(x, z); acc.x.push([xCm, zCm]); }
function carClear(px: number, pz: number, yaw: number, [l, w]: readonly [number, number]): boolean {
  const body = boxBody([px, pz], Math.atan2(Math.cos(yaw), -Math.sin(yaw)), l, w, 0.5, 1.9);
  return !seats.meets(body, 0.05) && !moving.meets(body);
}

function carFits(px: number, pz: number, yaw: number, env: readonly [number, number]): boolean {
  return inBounds(px, pz) && carClear(px, pz, yaw, env)
    && !railGrid.near(px, pz, 2.75 / CITY_UNIT)
    && !stopGrid.near(px, pz, 4.0 / CITY_UNIT)
    && carOnUniformSurface(wayQuery, px, pz, yaw, env[0], env[1])
    && (!wayQuery.onDrivableRoad(px, pz) || freeLaneM(map, px, pz, yaw, env[0], env[1]) >= FREE_LANE_M)
    && !hitsPlacedCar(px, pz, yaw, env[0], env[1])
    && !carHitsWater(map, px, pz, yaw, env[0], env[1], WATER_EDGE_MARGIN_M + QUANT_PAD_M)
    && !carHitsBridge(map, px, pz, yaw, env[0], env[1], 0.25 + QUANT_PAD_M)
    && !carHitsBuilding(nearbyBuildings(px, pz), px, pz, yaw, env[0], env[1], BUILDING_CLEAR_M + QUANT_PAD_M)
    && !hitsObstacle(px, pz, yaw, env[0] + QUANT_PAD_M * 2, env[1] + QUANT_PAD_M * 2);
}

/** The height all four wheels of the drawn car stand at, or null where the ground under them is not level. */
function wheelLevel(px: number, pz: number, yaw: number, kind: StreetAssetKind): number | null {
  const { lengthM, widthM } = STREET_CAR_SPECS[resolveStreetCar(kind, px, pz).id], { fx, fz, rx, rz } = carAxes(yaw);
  const under: number[] = [];
  for (const l of [0.29, 0.35]) for (const [a, b] of [[l, 0.44], [l, -0.44], [-l, 0.44], [-l, -0.44], [l, 0.36], [l, -0.36], [-l, 0.36], [-l, -0.36]] as const) {
    const y = heightAt(px + (fx * lengthM * a + rx * widthM * b) / CITY_UNIT, pz + (fz * lengthM * a + rz * widthM * b) / CITY_UNIT);
    if (y === undefined) return null;
    under.push(y);
  }
  const low = Math.min(...under), high = Math.max(...under);
  return high - low <= 0.01 / CITY_UNIT ? high : null;
}

for (const feat of raw.parkeervlak) {
  for (const rawRing of extractRings(feat)) {
    const rect = orientedRect(projectRing(rawRing, project));
    if (!rect || !inBounds(rect.cx, rect.cz)) continue;
    const lenM = rect.len * CITY_UNIT, widM = rect.wid * CITY_UNIT;
    if (lenM < 4.2 || widM < 1.8) continue;

    const ux = Math.cos(rect.yaw), uz = Math.sin(rect.yaw), vx = -uz, vz = ux;
    const angled = widM >= 4.05 && lenM >= 4.8;
    const spacingM = angled ? 2.65 : 5.75;
    const count = Math.floor((lenM - (angled ? 0.6 : 0.4)) / spacingM);
    for (let i = 0; i < count; i++) {
      const alongM = -lenM * 0.5 + (angled ? 1.45 : 2.95) + i * spacingM;
      const seed = hash2d(rect.cx + alongM * 0.1, rect.cz + i * 0.37, 202);
      if (rand01(seed) > 0.72) continue;

      const jA = (rand01(seed ^ 0x1357) - 0.5) * (angled ? 0.14 : 0.34) / CITY_UNIT;
      const jV = (rand01(seed ^ 0x2468) - 0.5) * 0.1 / CITY_UNIT;
      const px0 = rect.cx + ux * (alongM / CITY_UNIT + jA) + vx * jV;
      const pz0 = rect.cz + uz * (alongM / CITY_UNIT + jA) + vz * jV;
      const flip = ((seed >>> 16) & 1) ? Math.PI : 0, jY = (rand01(seed ^ 0x9999) - 0.5) * 0.04;
      const primaryYaw = (angled ? dirToCarYaw(vx, vz) : dirToCarYaw(ux, uz)) + flip + jY;
      const kind = pickSpreadKind(px0, pz0, seed, !angled && (seed >>> 8) % 9 === 0);
      if (!kind) { carDropped++; continue; }
      const env = kind.startsWith("van-") ? VAN_ENV : PASSENGER_ENV;

      // Keep car strictly aligned along its real bay direction; drop if it does not fit on one uniform surface.
      let placed: [number, number, number] | null = null;
      for (const [sa, sv] of SHIFTS_PRIMARY) {
        const cx = px0 + (ux * sa + vx * sv) / CITY_UNIT, cz = pz0 + (uz * sa + vz * sv) / CITY_UNIT;
        if (carFits(cx, cz, primaryYaw, env) && wheelLevel(cx, cz, primaryYaw, kind) !== null) { placed = [cx, cz, primaryYaw]; if (sa || sv) carMoved++; break; }
      }
      if (!placed) { carDropped++; continue; }
      const finalKind = !kindGrids.get(kind)!.near(placed[0], placed[1], SAME_TYPE_MIN_M / CITY_UNIT)
        ? kind : pickSpreadKind(placed[0], placed[1], seed ^ 0x55aa, false);
      const level = finalKind && wheelLevel(placed[0], placed[1], placed[2], finalKind);
      if (!finalKind || level === null) { carDropped++; continue; }
      const { acc, xCm, zCm } = accAt(placed[0], placed[1]);
      acc.c.push([ki(finalKind), xCm, zCm, qYaw(placed[2]), groundMm(level as number)]);
      carGrid.add(placed[0], placed[1], 0.4);
      placedCars.add(placed[0], placed[1], placed[2], env[0], env[1]);
      kindGrids.get(finalKind)!.add(placed[0], placed[1], 0);
      carCount++;
    }
  }
}

// 3. REAL MOORED CANAL BOATS STRICTLY PARALLEL TO STRAIGHT QUAYS (0.35..0.55 m hull gap, bow & stern verified)
let boatCount = 0;
const boatGrid = new SpatialGrid(5);
const moor = (kind: StreetAssetKind, x: number, z: number, yaw: number): void => {
  const { acc, xCm, zCm } = accAt(x, z);
  acc.b.push([ki(kind), xCm, zCm, qYaw(yaw)]);
  berths.take(kind, x, z, yaw); boatCount++;
};
for (const [a, b, nx, nz] of quayEdges(map, map.water)) {
  const dx = b[0] - a[0], dz = b[1] - a[1], segM = Math.hypot(dx, dz) * CITY_UNIT;
  if (segM < 8.5) continue;
  const ux = dx / (segM / CITY_UNIT), uz = dz / (segM / CITY_UNIT), yaw = Math.atan2(dz, dx);
  for (let cursorM = 3.8 + (hash2d(a[0], a[1], 303) % 6); cursorM < segM - 3.8;) {
    const t = cursorM / segM, bx = a[0] + dx * t + nx * (1.45 / CITY_UNIT), bz = a[1] + dz * t + nz * (1.45 / CITY_UNIT);
    const seed = hash2d(bx, bz, 309);
    cursorM += 11.5 + (seed % 11);
    const bowX = bx + ux * (2.6 / CITY_UNIT), bowZ = bz + uz * (2.6 / CITY_UNIT);
    const stnX = bx - ux * (2.6 / CITY_UNIT), stnZ = bz - uz * (2.6 / CITY_UNIT);
    if (!inBounds(bx, bz) || !onWater(map, bx, bz) || !onWater(map, bowX, bowZ) || !onWater(map, stnX, stnZ)) continue;
    if (!onWater(map, bx + nx * (2.4 / CITY_UNIT), bz + nz * (2.4 / CITY_UNIT))) continue;
    if (onBridgeDeck(map, bx, bz) || bridgeGrid.near(bx, bz, 7.0 / CITY_UNIT)) continue;
    if (berthGrid.near(bx, bz, 4.2 / CITY_UNIT) || routeGrid.near(bx, bz, 1.8 / CITY_UNIT) || boatGrid.near(bx, bz, 7.0 / CITY_UNIT)) continue;
    if (rand01(seed ^ 0x4444) > 0.72) continue;
    const kind = SLOOP_KINDS[(seed >>> 6) % SLOOP_KINDS.length]!, heading = yaw + (((seed >>> 14) & 1) ? Math.PI : 0) + (rand01(seed ^ 0x5555) - 0.5) * 0.03;
    if (!berths.fits(kind, bx, bz, heading)) continue;
    moor(kind, bx, bz, heading); boatGrid.add(bx, bz, 0.5);
  }
}
for (const [lon = 0, lat = 0] of [[4.8881, 52.3742], [4.8842, 52.3746], [4.8926, 52.3712], [4.8955, 52.3762], [4.8980, 52.3680], [4.8887, 52.3666]]) {
  const [tx, tz] = project(lat, lon);
  let bestD = 60 / CITY_UNIT, best: [number, number, number] | null = null;
  for (const [a, b, nx, nz] of quayEdges(map, map.water)) {
    const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5, d = Math.hypot(mx - tx, mz - tz);
    if (d < bestD && Math.hypot(b[0] - a[0], b[1] - a[1]) * CITY_UNIT >= 10) {
      const bx = mx + nx * (2.45 / CITY_UNIT), bz = mz + nz * (2.45 / CITY_UNIT), heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (onWater(map, bx, bz) && !bridgeGrid.near(bx, bz, 9 / CITY_UNIT) && !berthGrid.near(bx, bz, 8 / CITY_UNIT) && !routeGrid.near(bx, bz, 1.8 / CITY_UNIT) && berths.fits("boat-tour", bx, bz, heading)) {
        bestD = d; best = [bx, bz, heading];
      }
    }
  }
  if (best && !boatGrid.near(best[0], best[1], 8 / CITY_UNIT)) {
    moor("boat-tour", ...best); boatGrid.add(best[0], best[1], 4.5);
  }
}

// 4. ADDITIONAL REAL BGT LAMPS, BOLLARDS, BENCHES, BINS, BIKE RACKS
let furnCount = 0;
const onMap = mappedLand(map);
function addBgtPoint(feat: GeoFeature, kind: StreetAssetKind, minSepM: number): void {
  if (feat.geometry?.type !== "Point") return;
  const [lon, lat] = feat.geometry.coordinates as [number, number], [x, z] = project(lat, lon);
  if (!inBounds(x, z) || !onMap(x, z) || onWater(map, x, z) || furnGrid.near(x, z, minSepM / CITY_UNIT) || pointHitsPlacedCar(x, z, 0.55)) return;
  const { acc, xCm, zCm } = accAt(x, z), yaw = (hash2d(x, z, 701) % 628) / 100;
  if (moving.meets(placedBody(drawnProp(map, { kind, at: [x, z], yaw }, "furniture")))) return;
  acc.f.push([ki(kind), xCm, zCm, qYaw(yaw), groundMm(heightAt(x, z) ?? WALK_Y)]);
  furnGrid.add(x, z, 0.2); furnCount++;
}
for (const f of raw.palen) {
  const t = String(f.properties?.["plus_type"] ?? f.properties?.["type"] ?? "");
  if (t === "lichtmast") addBgtPoint(f, "street-lamp", 4.5);
  else if (t === "afsluiter" || t === "verkeerspaal") addBgtPoint(f, "street-bollard", 1.8);
}
for (const f of raw.meubilair) {
  const t = String(f.properties?.["plus_type"] ?? f.properties?.["type"] ?? "").toLowerCase();
  if (t.includes("bank")) addBgtPoint(f, "street-bench", 2.5);
  else if (t.includes("afval") || t.includes("bak")) addBgtPoint(f, "street-bin", 2.5);
  else if (t.includes("fiets")) addBgtPoint(f, "street-bike-rack", 2.5);
}

// 5. REAL BIKES ON CANAL BRIDGE RAILINGS, RACKS & QUAYS (0 on roads, tram tracks/platforms/doors, buildings or cars)
// Everything the street already draws at the near level (lamps, bollards, benches, racks, railings), the cars, the tree
// trunks and the furniture above, each with its real body: every bicycle stands clear of all of them.
const bodies = new BodyGrid(), hoopMesh = amsterdamStreetMesh("street-bike-rack", "near");
for (const prop of [...fixedProps, ...railings]) bodies.add(placedBody(prop));
for (const [x, z] of map.trees) bodies.add(boxBody([x, z], 0, 0.7, 0.7, 0, 3));
for (const [x, z, yaw, l, w] of placedCars.all()) bodies.add(boxBody([x, z], Math.atan2(Math.cos(yaw), -Math.sin(yaw)), l, w, 0.6, 1.8));
const hoops = fixedProps.filter((p) => p.near === hoopMesh && !inWay.some(({ at }) => Math.hypot(at[0] - p.at[0], at[1] - p.at[2]) < 0.75));
for (const [key, { f }] of tileMap) {
  const [col = 0, row = 0] = key.split("_").map(Number);
  for (const item of decodeStreetTile({ f }, [xMin, zMin], DETAIL_TILE, col, row, CITY_UNIT).furniture) {
    const prop = drawnProp(map, item, "furniture");
    bodies.add(placedBody(prop));
    if (item.kind === "street-bike-rack") hoops.push(prop);
  }
}
const bikeCount = placeBikes({
  map, ways: wayQuery, bodies, moving, railings, hoops, height: heightAt,
  nearBridge: (x, z) => bridgeGrid.near(x, z, 22 / CITY_UNIT),
  spotClear(bx, bz, onBridge) {
    if (!inBounds(bx, bz) || treeGrid.near(bx, bz, 0.78 / CITY_UNIT) || pointHitsPlacedCar(bx, bz, 0.45)) return false;
    if (railGrid.near(bx, bz, 2.9 / CITY_UNIT) || stopGrid.near(bx, bz, 5.0 / CITY_UNIT) || wayQuery.onPlatform(bx, bz)) return false;
    if (wayQuery.onDrivableRoad(bx, bz, onBridge ? 0.15 : 0.30) || wayQuery.onCycleway(bx, bz, 0.25)) return false;
    return onBridge || (!onWater(map, bx, bz) && !carHitsBuilding(nearbyBuildings(bx, bz), bx, bz, 0, 1.3, 1.3, 0.35));
  },
  kept(kind, x, z, yaw, y) {
    const [col, row] = tileOf(x, z), { xCm, zCm } = accAt(x, z);
    return decodeStreetTile({ k: [[ki(kind), xCm, zCm, qYaw(yaw), groundMm(y)]] }, [xMin, zMin], DETAIL_TILE, col, row, CITY_UNIT).bikes[0]!;
  },
  put(kind, x, z, yaw, y) { const { acc, xCm, zCm } = accAt(x, z); acc.k.push([ki(kind), xCm, zCm, qYaw(yaw), groundMm(y)]); },
});

// 6. REAL BGT ROAD SURFACE CLASSIFICATION PER WAY (RLE compressed)
const indexRoadSet = (feats: readonly GeoFeature[] | undefined): SpatialGrid => {
  const grid = new SpatialGrid(5);
  for (const feat of feats ?? []) for (const rawRing of extractRings(feat)) {
    const ring = projectRing(rawRing, project), rect = orientedRect(ring);
    if (!rect || !inBounds(rect.cx, rect.cz)) continue;
    grid.add(rect.cx, rect.cz, Math.min(rect.len * 0.45, 5.5));
    for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 6))) grid.add(ring[i]![0], ring[i]![1], 1.6);
  }
  return grid;
};
const [roadAsphaltGrid, roadBrickGrid, roadTilesGrid, roadOpenGrid] = [
  indexRoadSet(raw.roadsAsphalt), indexRoadSet(raw.roadsBrick), indexRoadSet(raw.roadsTiles), indexRoadSet(raw.roadsOpen),
];
const rawWaySurfaces = map.ways.map((w) => {
  if (w.kind !== "street" && w.kind !== "main" && w.kind !== "service" && w.kind !== "pedestrian") return ".";
  const mid = w.points[Math.floor(w.points.length / 2)];
  if (!mid) return ".";
  if (roadAsphaltGrid.near(mid[0], mid[1], 1.8)) return "a";
  if (roadBrickGrid.near(mid[0], mid[1], 1.8)) return "b";
  if (roadTilesGrid.near(mid[0], mid[1], 1.8)) return "t";
  return roadOpenGrid.near(mid[0], mid[1], 1.8) ? "c" : ".";
}).join("");

// 7. WRITE COMPACT INDEX (street.json) + PER-TILE CENTIMETRE FILES (street/<col>_<row>.json)
const streetDir = join(cityDir, "street");
await rm(streetDir, { recursive: true, force: true });
await mkdir(streetDir, { recursive: true });
const tileKeys = [...tileMap.keys()].sort();
let tilesBytes = 0;
for (const key of tileKeys) {
  const a = tileMap.get(key)!;
  const payload: CityStreetTileFile = {
    ...(a.h.length && { h: a.h }), ...(a.b.length && { b: a.b }), ...(a.c.length && { c: a.c }),
    ...(a.k.length && { k: a.k }), ...(a.f.length && { f: a.f }), ...(a.x.length && { x: a.x }),
  };
  const body = JSON.stringify(payload);
  tilesBytes += body.length;
  await writeFile(join(streetDir, `${key}.json`), body);
}
const indexBody = JSON.stringify({
  version: 2, unit: CITY_UNIT, tileSize: DETAIL_TILE, origin: [xMin, zMin], tiles: tileKeys,
  sources: [
    "Gemeente Amsterdam BAG Ligplaatsen (api.data.amsterdam.nl/v1/bag/ligplaatsen)",
    "PDOK BGT OGC API (wegdeel parkeervlak & road surfaces, paal lichtmast, straatmeubilair)",
    "PDOK Beeldmateriaal 2025 winter aerial ortho (moored canal boat density)",
    "Gemeente Amsterdam Panorama API (street and canal water photography)",
    "Objaverse 3D model library (allenai/objaverse)",
  ],
  waySurfaces: encodeWaySurfaces(rawWaySurfaces),
} satisfies CityStreetIndexFile);
await writeFile(join(cityDir, "street.json"), indexBody);
console.log(`Wrote street.json (${(indexBody.length / 1024).toFixed(1)} KB) + ${tileKeys.length} tiles (${(tilesBytes / 1024).toFixed(1)} KB): hb=${hbCount} boats=${boatCount} cars=${carCount} (moved=${carMoved} dropped=${carDropped}) bikes=${bikeCount.rails + bikeCount.racks + bikeCount.trees} (rails=${bikeCount.rails} racks=${bikeCount.racks} trees=${bikeCount.trees}) furn=${furnCount} left out=${inWay.length}`);
