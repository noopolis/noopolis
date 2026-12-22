// Bakes real-data Amsterdam street, boat, houseboat, parked vehicle and bicycle placements into
// packages/registry/cities/<city>/street.json from BAG ligplaatsen, PDOK BGT, canal quays and bridge decks.
// Usage: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-street.ts amsterdam
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { canalFleet } from "../src/worlds/engines/street/layout/city-canal-boats.ts";
import { poseAt } from "../src/worlds/engines/street/layout/city-canal-routes.ts";
import { CITY_UNIT, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { onWater } from "../src/worlds/engines/street/layout/city-bridge-arches.ts";
import { onBridgeDeck } from "../src/worlds/engines/street/layout/city-bridge-decks.ts";
import { STREET_ASSET_KINDS, type CityStreetFile, type StreetAssetKind } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { quayEdges } from "../src/worlds/engines/street/three/city-quay-walls.ts";
import { fetchAmsterdamStreetRaw, hash2d, orientedRect, projectRing, rand01, SpatialGrid, type GeoFeature } from "./city-map-bake-street-fetch.ts";

const KIND_INDEX = new Map<StreetAssetKind, number>(STREET_ASSET_KINDS.map((k, i) => [k, i]));
const ki = (k: StreetAssetKind): number => KIND_INDEX.get(k)!;
const CAR_KINDS: readonly StreetAssetKind[] = [
  "car-saloon-c", "car-suv-a", "car-saloon-b", "car-saloon-a",
  "car-saloon-d", "car-hatch-b", "car-saloon-c", "car-suv-a",
  "car-saloon-b", "car-saloon-a", "car-city-a", "car-hatch-a",
];
const VAN_KINDS: readonly StreetAssetKind[] = ["van-delivery-a", "van-compact-a"];
const BIKE_KINDS: readonly StreetAssetKind[] = [
  "bike-omafiets", "bike-omafiets-green", "bike-omafiets-red",
  "bike-vintage", "bike-vintage-blue", "bike-road", "bike-road-cream",
];
const SLOOP_KINDS: readonly StreetAssetKind[] = ["boat-sloop-classic", "boat-sloop-open", "boat-open-wood"];

const repoRoot = resolve(process.argv[3] || ".");
const cityId = process.argv[2] || "amsterdam";
if (cityId !== "amsterdam") throw new Error("Only amsterdam is configured right now");

const cityDir = join(repoRoot, "packages/registry/cities", cityId);
const cityDef = parseCityDefinition(JSON.parse(await readFile(join(cityDir, "city.json"), "utf8")), cityId);
const mapFile = JSON.parse(await readFile(join(cityDir, "map.json"), "utf8")) as CityMapFile;
const settledFile = JSON.parse(await readFile(join(cityDir, "settled.json"), "utf8"));
const map = decodeCityMap(cityId, { map: mapFile, settled: settledFile }, "kept");
const { project } = cityProjection(cityDef.map.origin);
const raw = await fetchAmsterdamStreetRaw(repoRoot);

const [xMin = 0, xMax = 0, zMin = 0, zMax = 0] = map.bounds;
const inBounds = (x: number, z: number): boolean => x >= xMin && x <= xMax && z >= zMin && z <= zMax;

// Moving canal boat routes so moored boats never overlap a sailing tour boat or sloop!
const fleet = canalFleet(map);
const routeGrid = new SpatialGrid(5);
for (const route of fleet.routes) {
  const halfBeam = route.hull.beam * 0.55;
  for (let s = 0; s < route.total; s += 1.0) {
    const p = poseAt(route, s);
    routeGrid.add(p.at[0], p.at[1], halfBeam);
  }
}

const samplePolyline = (points: readonly (readonly [number, number])[], step: number, grid: SpatialGrid): void => {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let s = 0; s <= steps; s++) { const t = s / steps; grid.add(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0); }
  }
};
const treeGrid = new SpatialGrid(4);
for (const [tx, tz] of map.trees) treeGrid.add(tx, tz, 0);
const railGrid = new SpatialGrid(4);
for (const rail of map.rails) samplePolyline(rail.points, 1.5, railGrid);
const furnGrid = new SpatialGrid(3);
for (const f of map.furniture) furnGrid.add(f.at[0], f.at[1], 0);
const bridgeGrid = new SpatialGrid(6);
for (const w of map.ways) if (w.bridge) samplePolyline(w.points, 2, bridgeGrid);

// 1. REAL HOUSEBOAT BERTHS FROM BAG LIGPLAATSEN (zero invented berths)
const QUANT = 25;
const q = (v: number): number => Math.round(v * QUANT);
const qYaw = (y: number): number => Math.round(y * 1000);

const houseboats: [number, number, number, number, number, number, number][] = [];
const berthGrid = new SpatialGrid(8);

for (const feat of raw.ligplaatsen) {
  const g = feat.geometry;
  if (!g || g.type !== "Polygon") continue;
  const ring = projectRing((g.coordinates as number[][][])[0] ?? [], project);
  const rect = orientedRect(ring);
  if (!rect || !inBounds(rect.cx, rect.cz)) continue;
  const lenM = rect.len * CITY_UNIT;
  const widM = rect.wid * CITY_UNIT;
  if (lenM < 6 || lenM > 38 || widM < 2.2 || widM > 9.5) continue;
  const h = hash2d(rect.cx, rect.cz, 101);
  // 4-type Amsterdam houseboat mix: wide -> woonark/box; slender -> barge/old ship.
  const kind: StreetAssetKind = widM >= 4.45
    ? (h % 3 === 0 ? "houseboat-box" : "houseboat-woonark")
    : lenM <= 15.5
      ? (h % 2 === 0 ? "houseboat-ship" : "houseboat-woonark")
      : (h % 3 === 0 ? "houseboat-ship" : "houseboat-barge");
  const lit = (h >>> 4) % 100 < 68 ? 1 : 0;
  houseboats.push([ki(kind), q(rect.cx), q(rect.cz), qYaw(rect.yaw), Math.round(lenM * 100), Math.round(widM * 100), lit]);
  berthGrid.add(rect.cx, rect.cz, Math.max(rect.len * 0.55, 2.5));
}

// 2. REAL PARKED CARS & VANS FROM PDOK BGT PARKEERVLAK
const cars: [number, number, number, number][] = [];
const carGrid = new SpatialGrid(3);

function extractRings(feat: GeoFeature): number[][][] {
  const g = feat.geometry;
  if (!g) return [];
  if (g.type === "Polygon") return [(g.coordinates as number[][][])[0] ?? []];
  if (g.type === "MultiPolygon") return (g.coordinates as number[][][][]).map((p) => p[0] ?? []);
  return [];
}

for (const feat of raw.parkeervlak) {
  for (const rawRing of extractRings(feat)) {
    const ring = projectRing(rawRing, project);
    const rect = orientedRect(ring);
    if (!rect || !inBounds(rect.cx, rect.cz)) continue;
    const lenM = rect.len * CITY_UNIT;
    const widM = rect.wid * CITY_UNIT;
    if (lenM < 4.2 || widM < 1.8) continue;

    const ux = Math.cos(rect.yaw), uz = Math.sin(rect.yaw);
    const vx = -uz, vz = ux;
    // Wide parking strips (>= 3.85 m) hold angled/perpendicular canal-side cars; narrower strips hold parallel cars
    const angled = widM >= 3.85 && lenM >= 4.8;
    const spacingM = angled ? 2.65 : 5.75;
    const count = Math.floor((lenM - (angled ? 0.6 : 0.4)) / spacingM);
    if (count <= 0) continue;

    for (let i = 0; i < count; i++) {
      const alongM = -lenM * 0.5 + (angled ? 1.45 : 2.95) + i * spacingM;
      const seed = hash2d(rect.cx + alongM * 0.1, rect.cz + i * 0.37, 202);
      // Realistic ~72% occupancy with natural empty spaces
      if (rand01(seed) > 0.72) continue;

      const jitterAlong = (rand01(seed ^ 0x1357) - 0.5) * (angled ? 0.14 : 0.36) / CITY_UNIT;
      const jitterAcross = (rand01(seed ^ 0x2468) - 0.5) * 0.12 / CITY_UNIT;
      const px = rect.cx + ux * (alongM / CITY_UNIT + jitterAlong) + vx * jitterAcross;
      const pz = rect.cz + uz * (alongM / CITY_UNIT + jitterAlong) + vz * jitterAcross;
      if (!inBounds(px, pz)) continue;
      const flip = ((seed >>> 16) & 1) ? Math.PI : 0;
      const baseYaw = angled ? rect.yaw + Math.PI * 0.5 + flip : rect.yaw + flip;
      const yaw = baseYaw + (rand01(seed ^ 0x9999) - 0.5) * 0.06;
      const cx = Math.cos(yaw), cz = Math.sin(yaw);
      const halfL = 2.15 / CITY_UNIT, halfW = 0.85 / CITY_UNIT;
      // Keep entire car footprint cleanly off canal water, bridges, trees, tram rails & mapped furniture!
      if (
        onWater(map, px, pz) || onBridgeDeck(map, px, pz) ||
        onWater(map, px + cx * halfL + cz * halfW, pz + cz * halfL - cx * halfW) ||
        onWater(map, px + cx * halfL - cz * halfW, pz + cz * halfL + cx * halfW) ||
        onWater(map, px - cx * halfL + cz * halfW, pz - cz * halfL - cx * halfW) ||
        onWater(map, px - cx * halfL - cz * halfW, pz - cz * halfL + cx * halfW)
      ) continue;
      if (treeGrid.near(px, pz, 1.95 / CITY_UNIT)) continue;
      if (railGrid.near(px, pz, 2.55 / CITY_UNIT)) continue;
      if (furnGrid.near(px, pz, 1.05 / CITY_UNIT)) continue;
      if (carGrid.near(px, pz, (angled ? 2.3 : 4.75) / CITY_UNIT)) continue;

      const isVan = !angled && (seed >>> 8) % 9 === 0;
      const kind = isVan
        ? VAN_KINDS[(seed >>> 12) % VAN_KINDS.length]!
        : CAR_KINDS[(seed >>> 10) % CAR_KINDS.length]!;
      cars.push([ki(kind), q(px), q(pz), qYaw(yaw)]);
      carGrid.add(px, pz, 0.4);
    }
  }
}

// 3. REAL MOORED CANAL BOATS (SLOOPS, OPEN BOATS, TOUR BOATS AT DOCKS) ALONG EXPOSED QUAYS
const boats: [number, number, number, number][] = [];
const boatGrid = new SpatialGrid(5);

for (const [a, b, nx, nz] of quayEdges(map, map.water)) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const segLen = Math.hypot(dx, dz);
  const segM = segLen * CITY_UNIT;
  if (segM < 6.0) continue;
  const yaw = Math.atan2(dz, dx);
  let cursorM = 3.2 + (hash2d(a[0], a[1], 303) % 7);
  while (cursorM < segM - 3.2) {
    const t = cursorM / segM;
    const edgeX = a[0] + dx * t;
    const edgeZ = a[1] + dz * t;
    // Place boat snugly on water side (1.35 m from quay wall) while keeping central navigation channel clear
    const bx = edgeX + nx * (1.35 / CITY_UNIT);
    const bz = edgeZ + nz * (1.35 / CITY_UNIT);
    const seed = hash2d(bx, bz, 309);
    // Advance irregularly (11 to 22 m) matching 2025 winter aerial photo density
    cursorM += 11.5 + (seed % 11);

    if (!inBounds(bx, bz)) continue;
    // Check both boat center AND opposite side of hull are on open water (keeps narrow culverts clear)
    if (!onWater(map, bx, bz) || !onWater(map, bx + nx * (2.6 / CITY_UNIT), bz + nz * (2.6 / CITY_UNIT))) continue;
    if (onBridgeDeck(map, bx, bz) || bridgeGrid.near(bx, bz, 6.5 / CITY_UNIT)) continue;
    if (berthGrid.near(bx, bz, 3.8 / CITY_UNIT)) continue;
    if (routeGrid.near(bx, bz, 1.6 / CITY_UNIT)) continue;
    if (boatGrid.near(bx, bz, 6.8 / CITY_UNIT)) continue;

    // 70% mooring occupancy along clear quay stretches
    if (rand01(seed ^ 0x4444) > 0.72) continue;

    const kind = SLOOP_KINDS[(seed >>> 6) % SLOOP_KINDS.length]!;
    const flip = ((seed >>> 14) & 1) ? Math.PI : 0;
    const boatYaw = yaw + flip + (rand01(seed ^ 0x5555) - 0.5) * 0.07;
    boats.push([ki(kind), q(bx), q(bz), qYaw(boatYaw)]);
    boatGrid.add(bx, bz, 0.5);
  }
}

// Also place moored canal tour boats at real central canal boarding quays (clear of bridges & berths)
for (const [lon = 0, lat = 0] of [
  [4.8881, 52.3742], // Herengracht / Westerkerk area
  [4.8842, 52.3746], // Prinsengracht near Westerkerk
  [4.8926, 52.3712], // Rokin quay
  [4.8955, 52.3762], // Damrak boarding jetty
  [4.8980, 52.3680], // Amstel boarding quay
  [4.8887, 52.3666], // Keizersgracht south
]) {
  const [tx, tz] = project(lat, lon);
  // Find nearest exposed quay edge within 60 m
  let bestD = 60 / CITY_UNIT;
  let bestSpot: [number, number, number] | null = null;
  for (const [a, b, nx, nz] of quayEdges(map, map.water)) {
    const mx = (a[0] + b[0]) * 0.5, mz = (a[1] + b[1]) * 0.5;
    const d = Math.hypot(mx - tx, mz - tz);
    if (d < bestD && Math.hypot(b[0] - a[0], b[1] - a[1]) * CITY_UNIT >= 10) {
      const bx = mx + nx * (2.2 / CITY_UNIT), bz = mz + nz * (2.2 / CITY_UNIT);
      if (onWater(map, bx, bz) && !bridgeGrid.near(bx, bz, 9 / CITY_UNIT) && !berthGrid.near(bx, bz, 8 / CITY_UNIT) && !routeGrid.near(bx, bz, 1.8 / CITY_UNIT)) {
        bestD = d;
        bestSpot = [bx, bz, Math.atan2(b[1] - a[1], b[0] - a[0])];
      }
    }
  }
  if (bestSpot && !boatGrid.near(bestSpot[0], bestSpot[1], 8 / CITY_UNIT)) {
    boats.push([ki("boat-tour"), q(bestSpot[0]), q(bestSpot[1]), qYaw(bestSpot[2])]);
    boatGrid.add(bestSpot[0], bestSpot[1], 4.5);
  }
}

// 4. REAL BIKES: DENSE & IRREGULAR ON CANAL BRIDGE RAILINGS + RACKS, THIN SCATTERED ON QUAYS
const bikes: [number, number, number, number][] = [];
const bikeGrid = new SpatialGrid(2);

// 4a. Dense irregular clusters on both rails of every Amsterdam canal bridge!
for (const w of map.ways) {
  if (!w.bridge) continue;
  const halfW = (w.width ? w.width * 0.5 : 3.2 / CITY_UNIT) - 0.32 / CITY_UNIT;
  for (let i = 0; i + 1 < w.points.length; i++) {
    const a = w.points[i]!, b = w.points[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    const lenM = len * CITY_UNIT;
    if (lenM < 2.2) continue;
    const ux = dx / len, uz = dz / len;
    const nx = -uz, nz = ux;
    const wayYaw = Math.atan2(dz, dx);

    for (const side of [-1, 1] as const) {
      let posM = 0.45 + (hash2d(a[0], a[1], side > 0 ? 401 : 402) % 60) * 0.01;
      let runCount = 0;
      while (posM < lenM - 0.45) {
        const s = hash2d(a[0] + ux * (posM / CITY_UNIT), a[1] + uz * (posM / CITY_UNIT), 410 + side);
        // Dense rows of 10-16 bikes leaning along Amsterdam bridge railings with occasional organic breaks
        if (runCount >= 11 && (s % 6) === 0) {
          posM += 1.0 + (s % 10) * 0.08;
          runCount = 0;
          continue;
        }
        const bx = a[0] + ux * (posM / CITY_UNIT) + nx * side * halfW;
        const bz = a[1] + uz * (posM / CITY_UNIT) + nz * side * halfW;
        if (inBounds(bx, bz) && !bikeGrid.near(bx, bz, 0.30 / CITY_UNIT)) {
          const isCargo = posM < 2.2 && (s >>> 8) % 16 === 0;
          const kind = isCargo ? "bike-cargo" : BIKE_KINDS[(s >>> 5) % BIKE_KINDS.length]!;
          // Irregular leaning angle against the bridge railing (+/- 30 deg, mixed forward/backward)
          const alongRail = ((s >>> 12) & 1) ? 0 : Math.PI;
          const lean = ((rand01(s ^ 0x7777) - 0.5) * 0.92);
          const bikeYaw = wayYaw + alongRail + (isCargo ? 0.10 : lean);
          bikes.push([ki(kind), q(bx), q(bz), qYaw(bikeYaw)]);
          bikeGrid.add(bx, bz, 0.08);
          runCount++;
        }
        posM += 0.36 + rand01(s ^ 0x8888) * 0.28;
      }
    }
  }
}

// 4b. Bikes clustered around mapped bike racks + thin scattered bikes near canal trees/bollards
for (const f of map.furniture) {
  if (f.kind !== "bike-rack") continue;
  const seed = hash2d(f.at[0], f.at[1], 501);
  const count = 2 + (seed % 4);
  const baseYaw = (seed % 628) / 100;
  for (let k = 0; k < count; k++) {
    const sk = hash2d(f.at[0] + k * 0.19, f.at[1] - k * 0.13, 509 + k);
    const off = ((k - (count - 1) * 0.5) * 0.72 + (rand01(sk) - 0.5) * 0.18) / CITY_UNIT;
    const bx = f.at[0] + Math.cos(baseYaw) * off;
    const bz = f.at[1] + Math.sin(baseYaw) * off;
    if (!inBounds(bx, bz) || onWater(map, bx, bz) || bikeGrid.near(bx, bz, 0.48 / CITY_UNIT)) continue;
    const kind = (sk >>> 10) % 12 === 0 ? "bike-cargo" : BIKE_KINDS[(sk >>> 4) % BIKE_KINDS.length]!;
    const yaw = baseYaw + Math.PI * 0.5 + (((sk >>> 7) & 1) ? Math.PI : 0) + (rand01(sk ^ 0x3333) - 0.5) * 0.28;
    bikes.push([ki(kind), q(bx), q(bz), qYaw(yaw)]);
    bikeGrid.add(bx, bz, 0.12);
  }
}

// 4c. Irregular bike clumps around street trees near bridges & thin scattered bikes along quays
for (const [tx, tz] of map.trees) {
  const s = hash2d(tx, tz, 601);
  const nearBridge = bridgeGrid.near(tx, tz, 22 / CITY_UNIT);
  if (!nearBridge && (s % 4) !== 0) continue;
  const cluster = nearBridge ? 3 + (s % 4) : 1;
  const baseAng = rand01(s ^ 0x1111) * Math.PI * 2;
  for (let c = 0; c < cluster; c++) {
    const sc = hash2d(tx + c * 0.23, tz - c * 0.17, 610 + c);
    const ang = baseAng + (c - (cluster - 1) * 0.5) * 0.52 + (rand01(sc ^ 0x1234) - 0.5) * 0.25;
    const rad = (0.88 + rand01(sc ^ 0x4321) * 0.72) / CITY_UNIT;
    const bx = tx + Math.cos(ang) * rad;
    const bz = tz + Math.sin(ang) * rad;
    if (!inBounds(bx, bz) || onWater(map, bx, bz) || carGrid.near(bx, bz, 1.15 / CITY_UNIT) || bikeGrid.near(bx, bz, 0.48 / CITY_UNIT)) continue;
    const kind = (sc >>> 9) % 12 === 0 ? "bike-cargo" : BIKE_KINDS[(sc >>> 4) % BIKE_KINDS.length]!;
    bikes.push([ki(kind), q(bx), q(bz), qYaw(ang + Math.PI * 0.5 + (rand01(sc ^ 0x2222) - 0.5) * 0.45)]);
    bikeGrid.add(bx, bz, 0.12);
  }
}

// 5. ADDITIONAL REAL BGT LAMPS, BOLLARDS, BENCHES, BINS, BIKE RACKS (deduplicated against map.furniture & cars)
const furniture: [number, number, number, number][] = [];

function addBgtPoint(feat: GeoFeature, kind: StreetAssetKind, minSepM: number): void {
  const g = feat.geometry;
  if (!g || g.type !== "Point") return;
  const [lon, lat] = g.coordinates as [number, number];
  const [x, z] = project(lat, lon);
  if (!inBounds(x, z) || onWater(map, x, z)) return;
  if (furnGrid.near(x, z, minSepM / CITY_UNIT)) return;
  if (carGrid.near(x, z, 1.35 / CITY_UNIT)) return;
  const seed = hash2d(x, z, 701);
  furniture.push([ki(kind), q(x), q(z), qYaw((seed % 628) / 100)]);
  furnGrid.add(x, z, 0.2);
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

// 6. REAL BGT ROAD SURFACE CLASSIFICATION PER WAY (a=asphalt, b=fired brick, t=tiles, c=concrete pavers)
const indexRoadSet = (feats: readonly GeoFeature[] | undefined): SpatialGrid => {
  const grid = new SpatialGrid(5);
  for (const feat of feats ?? []) {
    for (const rawRing of extractRings(feat)) {
      const ring = projectRing(rawRing, project);
      const rect = orientedRect(ring);
      if (!rect || !inBounds(rect.cx, rect.cz)) continue;
      grid.add(rect.cx, rect.cz, Math.min(rect.len * 0.45, 5.5));
      for (let i = 0; i < ring.length; i += Math.max(1, Math.floor(ring.length / 6))) grid.add(ring[i]![0], ring[i]![1], 1.6);
    }
  }
  return grid;
};
const [roadAsphaltGrid, roadBrickGrid, roadTilesGrid, roadOpenGrid] = [
  indexRoadSet(raw.roadsAsphalt), indexRoadSet(raw.roadsBrick), indexRoadSet(raw.roadsTiles), indexRoadSet(raw.roadsOpen),
];
const waySurfaces = map.ways.map((w) => {
  if (w.kind !== "street" && w.kind !== "main" && w.kind !== "service" && w.kind !== "pedestrian") return ".";
  const mid = w.points[Math.floor(w.points.length / 2)];
  if (!mid) return ".";
  if (roadAsphaltGrid.near(mid[0], mid[1], 1.8)) return "a";
  if (roadBrickGrid.near(mid[0], mid[1], 1.8)) return "b";
  if (roadTilesGrid.near(mid[0], mid[1], 1.8)) return "t";
  return roadOpenGrid.near(mid[0], mid[1], 1.8) ? "c" : ".";
}).join("");

const out: CityStreetFile = {
  version: 1, unit: CITY_UNIT, quant: QUANT,
  sources: [
    "Gemeente Amsterdam BAG Ligplaatsen (api.data.amsterdam.nl/v1/bag/ligplaatsen)",
    "PDOK BGT OGC API (wegdeel parkeervlak & road surfaces, paal lichtmast, straatmeubilair)",
    "PDOK Beeldmateriaal 2025 winter aerial ortho (moored canal boat density)",
    "Gemeente Amsterdam Panorama API (street and canal water photography)",
    "Objaverse 3D model library (allenai/objaverse)",
  ],
  houseboats, boats, cars, bikes, furniture, waySurfaces,
};

const dest = join(cityDir, "street.json");
const text = JSON.stringify(out);
await writeFile(dest, text);
console.log(`Wrote ${dest} (${(text.length / 1024).toFixed(1)} KB): houseboats=${houseboats.length}, boats=${boats.length}, cars=${cars.length}, bikes=${bikes.length}, furniture=${furniture.length}`);
