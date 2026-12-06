// City road traffic profiles: mode shares, urban speeds, lane side, fleet counts and signal timing
// calibrated from each city's mobility research and behavior preset. Pure data, never skin-dependent.
import type { BehaviorSettings } from "@noopolis/model";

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
    carShare: 0.08,
    speedKmh: 20,
    walkSpeedMs: 1.34,
    driveSide: "right",
    vanCount: 10,
    taxiCount: 10,
    maxParkingPlaces: 12,
    maxTaxiRanks: 5,
    maxDepots: 2,
    signalCycleTicks: 14,
    signalOpenTicks: 7,
    minDriveDistanceUnits: 45,
  },
  berlin: {
    carShare: 0.22,
    speedKmh: 30,
    walkSpeedMs: 1.42,
    driveSide: "right",
    vanCount: 16,
    taxiCount: 16,
    maxParkingPlaces: 16,
    maxTaxiRanks: 6,
    maxDepots: 3,
    signalCycleTicks: 16,
    signalOpenTicks: 8,
    minDriveDistanceUnits: 35,
  },
  paris: {
    carShare: 0.12,
    speedKmh: 22,
    walkSpeedMs: 1.36,
    driveSide: "right",
    vanCount: 14,
    taxiCount: 18,
    maxParkingPlaces: 14,
    maxTaxiRanks: 6,
    maxDepots: 2,
    signalCycleTicks: 14,
    signalOpenTicks: 7,
    minDriveDistanceUnits: 40,
  },
  tokyo: {
    carShare: 0.04,
    speedKmh: 24,
    walkSpeedMs: 1.4,
    driveSide: "left",
    vanCount: 14,
    taxiCount: 28,
    maxParkingPlaces: 14,
    maxTaxiRanks: 8,
    maxDepots: 2,
    signalCycleTicks: 16,
    signalOpenTicks: 8,
    minDriveDistanceUnits: 50,
  },
  florence: {
    carShare: 0.05,
    speedKmh: 20,
    walkSpeedMs: 1.05,
    driveSide: "right",
    vanCount: 10,
    taxiCount: 10,
    maxParkingPlaces: 12,
    maxTaxiRanks: 5,
    maxDepots: 2,
    signalCycleTicks: 14,
    signalOpenTicks: 7,
    minDriveDistanceUnits: 45,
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
  const carShare = behavior?.modeShare?.car !== undefined
    ? Math.max(0, Math.min(0.6, behavior.modeShare.car))
    : base.carShare;
  const speedKmh = behavior?.speedKmh?.car !== undefined
    ? Math.max(10, Math.min(60, behavior.speedKmh.car))
    : base.speedKmh;
  return {
    cityId,
    ...base,
    carShare,
    speedKmh,
  };
}

/** Lane driving side for a real city (`"left"` in Tokyo, `"right"` in European cities). */
export function cityDriveSide(cityId: string | undefined): DriveSide {
  return cityId ? (CITY_TRAFFIC_DEFAULTS[cityId]?.driveSide ?? "right") : "right";
}
