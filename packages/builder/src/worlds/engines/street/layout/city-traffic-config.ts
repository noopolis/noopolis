// City road traffic profiles: mode shares, urban speeds, lane side, fleet counts and signal timing
// read from each city's city.json and behavior preset. Pure data, never skin-dependent.
import type { BehaviorSettings } from "@noopolis/model";
import { CITY_UNIT } from "./city-map-format.ts";
import { cityById, cityIds } from "./city-registry.ts";

export type DriveSide = "left" | "right";

export interface CityRoadNorms {
  /** Local urban kerb fillet radius in scene units (from city.json `kerbRadiusM`). */
  readonly kerbRadiusU: number;
  /** Longitudinal taper length per unit of lateral width/lane shift. */
  readonly mergeTaperRatio: number;
}

export interface CityTrafficProfile {
  readonly cityId: string;
  /** Target share of commuter trips that may drive when parking and distance favour it. */
  readonly carShare: number;
  /** Average urban car speed in km/h (used for the Simfile `car` movement profile). */
  readonly speedKmh: number;
  /** Default pedestrian speed in m/s calibrated to the city's population preset. */
  readonly walkSpeedMs: number;
  /** Which side of a two-way carriageway road vehicles keep to. */
  readonly driveSide: DriveSide;
  /** Number of delivery vans running morning commercial rounds. */
  readonly vanCount: number;
  /** Number of taxis operating from city ranks. */
  readonly taxiCount: number;
  /** Maximum number of destination parking places (garages, surface lots, street bays). */
  readonly maxParkingPlaces: number;
  /** Maximum number of taxi ranks. */
  readonly maxTaxiRanks: number;
  /** Maximum number of peripheral delivery depots. */
  readonly maxDepots: number;
  /** Base cyclic signal period in ticks (at 5s/tick: 14 ticks = 70s, 16 ticks = 80s). */
  readonly signalCycleTicks: number;
  /** Open (green) ticks per cycle at a standard signalised junction. */
  readonly signalOpenTicks: number;
}

const FALLBACK_TRAFFIC: Omit<CityTrafficProfile, "cityId"> = {
  carShare: 0.12,
  speedKmh: 24,
  walkSpeedMs: 1.34,
  driveSide: "right",
  vanCount: 10,
  taxiCount: 10,
  maxParkingPlaces: 12,
  maxTaxiRanks: 5,
  maxDepots: 2,
  signalCycleTicks: 14,
  signalOpenTicks: 7,
};

const cityTrafficConfig = (cityId: string) =>
  cityIds().includes(cityId) ? cityById(cityId).definition.traffic : undefined;

/** Resolves a city's road traffic profile from its city.json configuration and behavior settings. Returns null when cars are disallowed. */
export function resolveCityTrafficProfile(cityId: string, behavior?: BehaviorSettings, areaRatio?: number): CityTrafficProfile | null {
  if (behavior?.travelModes && !behavior.travelModes.includes("car")) return null;
  const cfg = cityTrafficConfig(cityId);
  const driveSide = cfg?.driveSide ?? FALLBACK_TRAFFIC.driveSide;
  const carShare = behavior?.modeShare?.car !== undefined
    ? Math.max(0, Math.min(0.6, behavior.modeShare.car))
    : (cfg?.carShare ?? FALLBACK_TRAFFIC.carShare);
  const speedKmh = behavior?.speedKmh?.car !== undefined
    ? Math.max(10, Math.min(60, behavior.speedKmh.car))
    : (cfg?.speedKmh ?? FALLBACK_TRAFFIC.speedKmh);
  const scale = areaRatio !== undefined && areaRatio < 0.99 ? Math.sqrt(Math.max(0.02, areaRatio)) : 1;
  const scaled = (value: number, floor: number): number =>
    scale < 1 ? Math.max(floor, Math.round(value * scale)) : value;
  return {
    cityId,
    carShare,
    speedKmh,
    walkSpeedMs: cfg?.walkSpeedMs ?? FALLBACK_TRAFFIC.walkSpeedMs,
    driveSide,
    vanCount: scaled(cfg?.vanCount ?? FALLBACK_TRAFFIC.vanCount, 4),
    taxiCount: scaled(cfg?.taxiCount ?? FALLBACK_TRAFFIC.taxiCount, 4),
    maxParkingPlaces: scaled(cfg?.maxParkingPlaces ?? FALLBACK_TRAFFIC.maxParkingPlaces, 3),
    maxTaxiRanks: scaled(cfg?.maxTaxiRanks ?? FALLBACK_TRAFFIC.maxTaxiRanks, 1),
    maxDepots: scaled(cfg?.maxDepots ?? FALLBACK_TRAFFIC.maxDepots, 1),
    signalCycleTicks: cfg?.signalCycleTicks ?? FALLBACK_TRAFFIC.signalCycleTicks,
    signalOpenTicks: cfg?.signalOpenTicks ?? FALLBACK_TRAFFIC.signalOpenTicks,
  };
}

/** Lane driving side for a real city, read from its city.json configuration. */
export function cityDriveSide(cityId: string | undefined): DriveSide {
  if (!cityId) return "right";
  return cityTrafficConfig(cityId)?.driveSide ?? "right";
}

const DEFAULT_KERB_RADIUS_M = 4.5;
const DEFAULT_MERGE_TAPER_RATIO = 4.5;

/** Local road geometry norms (kerb radius and merge taper ratio) from city.json. */
export function cityRoadNorms(cityId: string | undefined): CityRoadNorms {
  const cfg = cityId ? cityTrafficConfig(cityId) : undefined;
  return {
    kerbRadiusU: (cfg?.kerbRadiusM ?? DEFAULT_KERB_RADIUS_M) / CITY_UNIT,
    mergeTaperRatio: cfg?.mergeTaperRatio ?? DEFAULT_MERGE_TAPER_RATIO,
  };
}
