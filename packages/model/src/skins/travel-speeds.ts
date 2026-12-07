// Physical scale and urban speed limits for 3D street worlds at 1x real time.
// Calibrated to the 3D scene at residentScale = 1:
// a person is ~1.0 world unit tall (~1.75 m), a car is 2.44 world units long (~4.3 m),
// and a bus is 4.32 world units long (~7.6 m).
import { travelModeId } from "../project/world-transport-modes.ts";

// Named here so transport kinds can read speeds without a cycle back into this file.
export const transportKindIds = ["walk", "bicycle", "car", "horse", "cart", "boat", "bus", "train", "tram", "subway", "ferry"] as const;
export type TransportKindId = (typeof transportKindIds)[number];

// Real-world meters per 3D world unit at residentScale = 1.
export const METERS_PER_WORLD_UNIT = 1.75;

// Default simulation tick length for generated 3D street worlds (5 simulated seconds per tick).
export const DEFAULT_STREET_TICK = "5s";

// Default lead time before the earliest commute departure (15s = 3 ticks at 5s/tick; exact binary float).
export const DEFAULT_STREET_LEAD_MINUTES = 0.25;

// Realistic urban speed limits by transport mode in meters per second.
export const MODE_SPEED_LIMITS_MPS: Readonly<Record<TransportKindId, number>> = Object.freeze({
  walk: 1.4,     // ~5.0 km/h normal walking pace
  bicycle: 4.8,  // ~17.3 km/h urban cycling pace
  bus: 9.0,      // ~32.4 km/h urban bus limit (factoring stops and corners)
  tram: 10.0,    // ~36.0 km/h urban tram limit
  train: 11.0,   // ~39.6 km/h urban rail limit
  subway: 9.5,   // ~34.2 km/h urban metro limit
  ferry: 4.5,    // ~16.2 km/h harbour ferry
  car: 12.0,     // ~43.2 km/h urban car speed limit
  horse: 5.5,    // ~19.8 km/h trot/canter
  cart: 3.5,     // ~12.6 km/h horse-drawn cart
  boat: 4.5,     // ~16.2 km/h canal boat
});

const MODE_ALIASES: Readonly<Record<string, TransportKindId>> = Object.freeze({
  walk: "walk",
  walking: "walk",
  foot: "walk",
  bicycle: "bicycle",
  bike: "bicycle",
  cycle: "bicycle",
  cycling: "bicycle",
  car: "car",
  drive: "car",
  driving: "car",
  bus: "bus",
  tram: "tram",
  train: "train",
  rail: "train",
  subway: "subway",
  metro: "subway",
  ferry: "ferry",
  horse: "horse",
  mount: "horse",
  cart: "cart",
  boat: "boat",
});

function validScale(residentScale: number | undefined): number {
  return typeof residentScale === "number" && Number.isFinite(residentScale) && residentScale > 0
    ? residentScale
    : 1;
}

/** Real-world meters represented by one 3D world unit at the given residentScale. */
export function metersPerWorldUnit(residentScale = 1): number {
  return METERS_PER_WORLD_UNIT / validScale(residentScale);
}

/** 3D world units corresponding to one real-world meter at the given residentScale. */
export function worldUnitsPerMeter(residentScale = 1): number {
  return validScale(residentScale) / METERS_PER_WORLD_UNIT;
}

/** Realistic urban speed limit in meters per second for a travel mode. */
export function modeSpeedMps(mode?: string): number {
  const normalized = travelModeId(mode) ?? mode?.trim().toLowerCase();
  const kind = normalized ? MODE_ALIASES[normalized] : undefined;
  return kind ? MODE_SPEED_LIMITS_MPS[kind] : MODE_SPEED_LIMITS_MPS.walk;
}

/** Realistic urban speed in 3D world units per simulated second. */
export function modeSpeedUnitsPerSecond(mode?: string, residentScale = 1): number {
  return modeSpeedMps(mode) * worldUnitsPerMeter(residentScale);
}

/** Realistic urban speed in 3D world units per simulated minute (used by transit line tuning). */
export function modeSpeedUnitsPerMinute(mode?: string, residentScale = 1): number {
  return modeSpeedUnitsPerSecond(mode, residentScale) * 60;
}

/** Physical travel duration in simulated seconds for a 3D street path length. */
export function physicalTravelSeconds(pathLengthUnits: number, mode?: string, residentScale = 1): number {
  if (!Number.isFinite(pathLengthUnits) || pathLengthUnits <= 0) return 0;
  return pathLengthUnits / modeSpeedUnitsPerSecond(mode, residentScale);
}

/** Physical travel duration rounded to integer simulation ticks (minimum 1 tick for positive paths). */
export function physicalTravelTicks(
  pathLengthUnits: number,
  mode: string | undefined,
  tickSeconds: number,
  residentScale = 1,
): number {
  const step = Number.isFinite(tickSeconds) && tickSeconds > 0 ? tickSeconds : 1;
  return Math.max(1, Math.round(physicalTravelSeconds(pathLengthUnits, mode, residentScale) / step));
}

/** Converts a measured 3D world-unit displacement and real/simulated duration into meters per second. */
export function physicalSpeedMps(
  pathLengthUnits: number,
  durationSeconds: number,
  residentScale = 1,
): number {
  if (!Number.isFinite(pathLengthUnits) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0;
  return (pathLengthUnits * metersPerWorldUnit(residentScale)) / durationSeconds;
}
