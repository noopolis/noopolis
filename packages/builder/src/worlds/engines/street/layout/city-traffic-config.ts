// City road traffic profiles: mode shares, urban speeds, lane side, fleet counts and signal timing
// calibrated from each city's mobility research and behavior preset. Pure data, never skin-dependent.
import type { BehaviorSettings } from "@noopolis/model";
import { cityById, cityIds } from "./city-registry.ts";

export type DriveSide = "left" | "right";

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
  /** Minimum trip distance in world units before planner-driven residents prefer driving. */
  readonly minDriveDistanceUnits: number;
}

const CITY_TRAFFIC_DEFAULTS: Readonly<Record<string, Omit<CityTrafficProfile, "cityId">>> = {
  amsterdam: {
    carShare: 0.14,
    speedKmh: 20,
    walkSpeedMs: 1.34,
    driveSide: "right",
    vanCount: 40,
    taxiCount: 38,
    maxParkingPlaces: 8,
    maxTaxiRanks: 4,
    maxDepots: 2,
    signalCycleTicks: 14,
    signalOpenTicks: 7,
    minDriveDistanceUnits: 40,
  },
  berlin: {
    carShare: 0.30,
    speedKmh: 30,
    walkSpeedMs: 1.42,
    driveSide: "right",
    vanCount: 58,
    taxiCount: 52,
    maxParkingPlaces: 8,
    maxTaxiRanks: 4,
    maxDepots: 2,
    signalCycleTicks: 16,
    signalOpenTicks: 8,
    minDriveDistanceUnits: 32,
  },
  paris: {
    carShare: 0.20,
    speedKmh: 22,
    walkSpeedMs: 1.36,
    driveSide: "right",
    vanCount: 52,
    taxiCount: 68,
    maxParkingPlaces: 8,
    maxTaxiRanks: 4,
    maxDepots: 2,
    signalCycleTicks: 14,
    signalOpenTicks: 7,
    minDriveDistanceUnits: 36,
  },
  tokyo: {
    carShare: 0.10,
    speedKmh: 24,
    walkSpeedMs: 1.4,
    driveSide: "left",
    vanCount: 54,
    taxiCount: 92,
    maxParkingPlaces: 8,
    maxTaxiRanks: 5,
    maxDepots: 2,
    signalCycleTicks: 16,
    signalOpenTicks: 8,
    minDriveDistanceUnits: 42,
  },
  florence: {
    carShare: 0.14,
    speedKmh: 20,
    walkSpeedMs: 1.34,
    driveSide: "right",
    vanCount: 38,
    taxiCount: 38,
    maxParkingPlaces: 8,
    maxTaxiRanks: 4,
    maxDepots: 2,
    signalCycleTicks: 14,
    signalOpenTicks: 7,
    minDriveDistanceUnits: 38,
  },
};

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
  minDriveDistanceUnits: 40,
};

/** Resolves a city's road traffic profile from city research defaults and behavior settings. Returns null when cars are disallowed. */
export function resolveCityTrafficProfile(cityId: string, behavior?: BehaviorSettings): CityTrafficProfile | null {
  if (behavior?.travelModes && !behavior.travelModes.includes("car")) return null;
  const base = CITY_TRAFFIC_DEFAULTS[cityId] ?? FALLBACK_TRAFFIC;
  const driveSide = cityDriveSide(cityId);
  const carShare = behavior?.modeShare?.car !== undefined
    ? Math.max(0, Math.min(0.6, behavior.modeShare.car))
    : base.carShare;
  const speedKmh = behavior?.speedKmh?.car !== undefined
    ? Math.max(10, Math.min(60, behavior.speedKmh.car))
    : base.speedKmh;
  return {
    cityId,
    ...base,
    driveSide,
    carShare,
    speedKmh,
  };
}

/** Lane driving side for a real city, read from its city.json configuration. */
export function cityDriveSide(cityId: string | undefined): DriveSide {
  if (!cityId) return "right";
  const configured = cityIds().includes(cityId) ? cityById(cityId).definition.traffic?.driveSide : undefined;
  return configured ?? CITY_TRAFFIC_DEFAULTS[cityId]?.driveSide ?? "right";
}
