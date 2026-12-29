// Parks cars in the bays the city keeps in its parking register (parkeervakken, data.amsterdam.nl): each bay is one
// polygon. A bay whose car would not stand level, or would touch a tree, a lamp or a bridge, stays empty.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { cityProjection } from "@noopolis/model";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { onBridgeDeck } from "../src/worlds/engines/street/layout/city-bridge-decks.ts";
import type { StreetAssetKind } from "../src/worlds/engines/street/layout/city-map-street.ts";
import { carAxes, carHitsBridge, carHitsBuilding, carHitsWater, carOnUniformSurface, carOverlapsCar, carPointClearanceM, createWaySurfaceQuery, freeLaneM, nearestRoad, WATER_EDGE_MARGIN_M } from "../src/worlds/engines/street/layout/street-car-geometry.ts";
import { boxBody, type PlacedBody } from "../src/worlds/engines/street/three/street-prop-bodies.ts";
import { KIND_TO_CAR_ID, STREET_CAR_SPECS, streetCarPaints } from "../src/worlds/shared/three/index.ts";
import { createCarBoxIndex, extractRings, fetchJson, orientedRect, projectRing, type GeoFeature } from "./city-map-bake-street-fetch.ts";

/** The air a parked car keeps to the middle of a tree and of a lamp. */
export const TREE_M = 0.88, LAMP_M = 0.55;
const BRIDGE_M = 5, CAR_GAP_M = 0.32, LANE_M = 2.2, SAME_MODEL_M = 14, SAME_CAR_M = 40, SAME_PAINT_M = 16, WAY_OUT_M = 9.5, FILLED = 0.85, END_GAP_M = 0.4;
// How far a car may stand off the middle of its bay to pass a tree or a kerb: to its sides in steps of 15 cm, then ahead
// in metres. The drawn quay is often narrower than the true one, so a slanted car may also turn a little to the kerb.
const SIDES = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8] as const;
const ALONG = { turns: [0], sides: SIDES, aheads: [0, 0.3, -0.3] }, SLANTED = { turns: [0, 0.1, -0.1, 0.2, -0.2], sides: SIDES.slice(0, 5), aheads: [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75] };
const KINDS: readonly StreetAssetKind[] = ["car-hatch-a", "car-saloon-a", "car-suv-a", "car-hatch-b", "car-saloon-b", "car-saloon-d", "car-city-a", "van-delivery-a"];

export interface Bay { readonly x: number; readonly z: number; readonly yaw: number; readonly lengthM: number; /** Whether it stands at an angle to the kerb, with a neighbour close on both sides. */ readonly slanted: boolean; readonly charging: boolean }
export interface ParkedCar { readonly kind: StreetAssetKind; readonly x: number; readonly z: number; readonly yaw: number; readonly y: number; readonly body: PlacedBody; readonly slanted: boolean; /** Its place in the paints of its kind. */ readonly paint: number }

/** Every bay along the kerb of the named streets, in map units. */
export async function canalBays(repoRoot: string, streets: readonly string[], origin: readonly [number, number]): Promise<Bay[]> {
  const folder = join(repoRoot, ".local/street/amsterdam"), { project } = cityProjection(origin), bays: Bay[] = [];
  await mkdir(folder, { recursive: true });
  for (const street of streets) {
    const cache = join(folder, `bays-${street.toLowerCase().replace(/\W+/g, "-")}.json`), found: GeoFeature[] = [];
    if (existsSync(cache)) found.push(...JSON.parse(await readFile(cache, "utf8")) as GeoFeature[]);
    else {
      let next: string | undefined = `https://api.data.amsterdam.nl/v1/parkeervakken/parkeervakken?_format=geojson&_pageSize=2000&straatnaam=${encodeURIComponent(street)}`;
      while (next) {
        const page = await fetchJson(next) as { features: GeoFeature[]; _links?: { rel?: string; href?: string }[] };
        found.push(...page.features);
        next = page._links?.find((l) => l.rel === "next")?.href;
      }
      await writeFile(cache, JSON.stringify(found));
    }
    for (const bay of found) for (const ring of extractRings(bay)) {
      const rect = orientedRect(projectRing(ring, project));
      if (!rect) continue;
      // A slanted bay is a parallelogram: the long side is its true length.
      const slanted = bay.properties?.["type"] !== "Langs", points = projectRing(ring, project);
      const longest = Math.max(...points.map(([x, z], i) => { const [px, pz] = points[(i || points.length) - 1]!; return Math.hypot(x - px, z - pz); }));
      bays.push({ x: rect.cx, z: rect.cz, yaw: rect.yaw, lengthM: (slanted ? longest : rect.len) * CITY_UNIT, slanted, charging: JSON.stringify(bay.properties?.["regimes"] ?? "").includes("Opladen") });
    }
  }
  return bays;
}

export interface BayScene {
  readonly map: CityMap;
  readonly heightAt: (x: number, z: number) => number | undefined;
  /** Trees and lamps near a place, each with the air a car keeps to its middle in metres. */
  readonly posts: (x: number, z: number) => readonly (readonly [x: number, z: number, airM: number])[];
  readonly buildings: (x: number, z: number) => CityMap["buildings"];
  /** The parked cars outside the bays: one model keeps 40 m to them. */
  readonly others: readonly { readonly kind: StreetAssetKind; readonly x: number; readonly z: number }[];
  /** Whether a body meets something that stands or drives there. */
  readonly taken: (body: PlacedBody) => boolean;
}

/** Fills 85 of 100 bays; which ones stay empty and which car stands where follows from the seed. */
export function parkInBays(bays: readonly Bay[], { map, heightAt, posts, buildings, others, taken }: BayScene, roll: () => number): ParkedCar[] {
  const parked: ParkedCar[] = [], boxes = createCarBoxIndex(), want = Math.round(bays.length * FILLED), ways = createWaySurfaceQuery(map);
  const nearBridge = (x: number, z: number): boolean => Array.from({ length: 12 }, (_, i) => i * Math.PI / 6)
    .some((a) => onBridgeDeck(map, x + Math.cos(a) * BRIDGE_M / CITY_UNIT, z + Math.sin(a) * BRIDGE_M / CITY_UNIT));
  const level = (x: number, z: number, yaw: number, long: number, wide: number): number | undefined => {
    const { fx, fz, rx, rz } = carAxes(yaw), under: number[] = [];
    for (const l of [-0.36, -0.29, 0.29, 0.36]) for (const w of [-0.47, -0.36, 0.36, 0.47]) {
      const y = heightAt(x + (fx * long * l + rx * wide * w) / CITY_UNIT, z + (fz * long * l + rz * wide * w) / CITY_UNIT);
      if (y === undefined) return undefined;
      under.push(y);
    }
    return Math.max(...under) - Math.min(...under) <= 0.01 / CITY_UNIT ? Math.max(...under) : undefined;
  };
  /** A paint no car of this model has within 40 m, and if it can be no other car next to it, or -1. */
  const paintFor = (kind: StreetAssetKind, x: number, z: number): number => {
    const near = parked.filter((p) => Math.hypot(p.x - x, p.z - z) * CITY_UNIT < SAME_CAR_M + 0.1), paints = streetCarPaints(kind), count = paints.length, start = Math.floor(roll() * count);
    const free = Array.from({ length: count }, (_, i) => (start + i) % count).filter((paint) => !near.some((p) => p.kind === kind && streetCarPaints(p.kind)[p.paint] === paints[paint]));
    return free.find((paint) => !near.some((p) => streetCarPaints(p.kind)[p.paint] === paints[paint] && Math.hypot(p.x - x, p.z - z) * CITY_UNIT < SAME_PAINT_M)) ?? free[0] ?? -1;
  };
  const tryBay = (bay: Bay): ParkedCar | undefined => {
    const { turns, sides, aheads } = bay.slanted ? SLANTED : ALONG;
    const facing = Math.atan2(-Math.cos(bay.yaw), Math.sin(bay.yaw)) + (roll() < 0.5 ? Math.PI : 0) + (roll() - 0.5) * 0.03, start = Math.floor(roll() * KINDS.length);
    const kinds = KINDS.map((_, i) => KINDS[(start + i) % KINDS.length]!).filter((kind) => STREET_CAR_SPECS[KIND_TO_CAR_ID[kind]!].lengthM <= bay.lengthM - (bay.slanted ? 0 : END_GAP_M)
      && !parked.some((p) => p.kind === kind && Math.hypot(p.x - bay.x, p.z - bay.z) * CITY_UNIT < SAME_MODEL_M - 1.3)
      && !others.some((p) => p.kind === kind && Math.hypot(p.x - bay.x, p.z - bay.z) * CITY_UNIT < SAME_CAR_M + 1.5));
    for (const turn of turns) for (const kind of kinds) for (const step of sides) for (const ahead of aheads) {
      const { lengthM, widthM } = STREET_CAR_SPECS[KIND_TO_CAR_ID[kind]!], c = Math.cos(bay.yaw), s = Math.sin(bay.yaw), side = step * 0.15, yaw = facing + turn;
      if (!bay.slanted && Math.abs(ahead) > (bay.lengthM - lengthM) / 2) continue;
      const x = bay.x + (c * ahead - s * side) / CITY_UNIT, z = bay.z + (s * ahead + c * side) / CITY_UNIT, y = level(x, z, yaw, lengthM, widthM);
      if (y === undefined || !carOnUniformSurface(ways, x, z, yaw, lengthM + 0.06, widthM + 0.06) || nearBridge(x, z) || carHitsBridge(map, x, z, yaw, lengthM, widthM) || carHitsWater(map, x, z, yaw, lengthM, widthM, WATER_EDGE_MARGIN_M + 0.03)
        || carHitsBuilding(buildings(x, z), x, z, yaw, lengthM, widthM, 0.33)) continue;
      // A lane stays free beside a car on the road, and one beside it has a short way out.
      const road = nearestRoad(map, x, z);
      if (!road || (road.distance < road.half ? freeLaneM(map, x, z, yaw, lengthM, widthM) < LANE_M : road.distance * CITY_UNIT > WAY_OUT_M)) continue;
      const body = boxBody([x, z], Math.atan2(Math.cos(yaw), -Math.sin(yaw)), lengthM, widthM, 0.2, 1.9);
      if (posts(x, z).every(([px, pz, air]) => carPointClearanceM(x, z, yaw, lengthM, widthM, px, pz, CITY_UNIT) >= air) && !taken(body) && !boxes.near(x, z).some((box) => carOverlapsCar(x, z, yaw, lengthM, widthM, ...box, CAR_GAP_M))) {
        const paint = parked.some((p) => p.kind === kind && Math.hypot(p.x - x, p.z - z) * CITY_UNIT < SAME_MODEL_M + 0.05) ? -1 : paintFor(kind, x, z);
        if (paint >= 0) return { kind, x, z, yaw, y, body, slanted: bay.slanted, paint };
      }
    }
    return undefined;
  };
  const order = bays.map((bay) => ({ bay, at: roll() })).sort((a, b) => a.at - b.at);
  for (const { bay } of order) {
    if (parked.length >= want) break;
    const car = tryBay(bay);
    if (!car) continue;
    parked.push(car);
    const { lengthM, widthM } = STREET_CAR_SPECS[KIND_TO_CAR_ID[car.kind]!];
    boxes.add(car.x, car.z, car.yaw, lengthM, widthM);
  }
  return parked;
}
