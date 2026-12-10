// Pure metric classifiers and formatting helpers for Timeline Variant 1C trend tracks and Now card.
import type { LiveFrame, LiveWeather } from "../../simulation/live/index.ts";
import { crowdCounts, normalizeLiveFrame } from "../../worlds/contract/index.ts";
import { timeText, weatherText } from "./live-log.ts";

export const DAY_MINUTES = 1440;
export const BUCKET_MINUTES = 2;
export const BUCKET_COUNT = DAY_MINUTES / BUCKET_MINUTES;

export interface PeopleModeCounts {
  walk: number;
  bike: number;
  transit: number;
  car: number;
  unclassified: number;
  total: number;
  hasProfileSplit: boolean;
}

export interface VehicleCounts {
  transit: number;
  cars: number;
  total: number;
}

export interface TimelineWeatherPoint {
  cloud: number;
  rain: number;
  wind: number;
  sun: number;
  wet: number;
  phase?: string | undefined;
  tempC?: number | undefined;
}

export const wrapMinute = (minute: number): number => ((minute % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;

export function bucketKeyOf(minute: number): number {
  return Math.max(0, Math.min(BUCKET_COUNT - 1, Math.floor(wrapMinute(minute) / BUCKET_MINUTES)));
}

function classifyProfileKey(raw: string): "walk" | "bike" | "transit" | "car" {
  const key = raw.toLowerCase();
  // Two-wheelers on the cycle network: bicycles, e-bikes and the personal transport package's scooters.
  if (key.includes("bike") || key.includes("cycl") || key.includes("scooter")) return "bike";
  if (
    key.includes("tram") || key.includes("bus") || key.includes("train")
    || key.includes("subway") || key.includes("metro") || key.includes("ferry")
    || key.includes("rail") || key.includes("transit") || key.includes("service")
  ) return "transit";
  if (key.includes("car") || key.includes("drive") || key.includes("auto") || key.includes("cart") || key.includes("van") || key.includes("tug")) {
    return "car";
  }
  return "walk";
}

export function classifyPeopleCounts(frame: LiveFrame): PeopleModeCounts {
  const flowProfiles = frame.flows?.byProfile;
  const crowdProfiles = frame.crowd?.byProfile;
  const profileSource = flowProfiles && Object.keys(flowProfiles).length > 0
    ? flowProfiles
    : crowdProfiles && Object.keys(crowdProfiles).length > 0
      ? crowdProfiles
      : undefined;

  if (profileSource) {
    let walk = 0, bike = 0, transit = 0, car = 0;
    for (const [profile, count] of Object.entries(profileSource)) {
      if (!Number.isFinite(count) || count <= 0) continue;
      const bucket = classifyProfileKey(profile);
      if (bucket === "walk") walk += count;
      else if (bucket === "bike") bike += count;
      else if (bucket === "transit") transit += count;
      else car += count;
    }
    if (!flowProfiles) {
      for (const agent of frame.agents) {
        if (agent.id.includes(".") || !agent.to) continue;
        const bucket = agent.stage === "riding" || agent.service
          ? "transit"
          : classifyProfileKey(agent.mode ?? "walk");
        if (bucket === "walk") walk++;
        else if (bucket === "bike") bike++;
        else if (bucket === "transit") transit++;
        else car++;
      }
    }
    if (transit === 0) {
      const normalized = normalizeLiveFrame(frame);
      const crowd = normalized ? crowdCounts(normalized) : null;
      if (crowd && crowd.riding > 0) {
        const shift = Math.min(walk, crowd.riding);
        transit += shift;
        walk -= shift;
      }
    }
    const total = Math.round(walk + bike + transit + car);
    return { walk: Math.round(walk), bike: Math.round(bike), transit: Math.round(transit), car: Math.round(car), unclassified: 0, total, hasProfileSplit: true };
  }

  let walk = 0, bike = 0, transit = 0, car = 0, unclassified = 0;
  let recordedCohort = 0;
  let cohortTransit = 0;
  for (const agent of frame.agents) {
    if (!agent.to && !agent.footMoving && !agent.stage) continue;
    const isCohort = agent.id.includes(".");
    if (isCohort) recordedCohort++;
    const bucket = agent.stage === "riding" || agent.service
      ? "transit"
      : classifyProfileKey(agent.mode ?? "walk");
    if (bucket === "walk") walk++;
    else if (bucket === "bike") bike++;
    else if (bucket === "transit") {
      transit++;
      if (isCohort) cohortTransit++;
    } else car++;
  }

  const normalized = normalizeLiveFrame(frame);
  const crowd = normalized ? crowdCounts(normalized) : null;
  if (crowd) {
    const extraMoving = Math.max(0, crowd.moving - recordedCohort);
    const extraRiding = Math.min(extraMoving, Math.max(0, crowd.riding - cohortTransit));
    transit += extraRiding;
    unclassified += extraMoving - extraRiding;
  }

  const total = walk + bike + transit + car + unclassified;
  return { walk, bike, transit, car, unclassified, total, hasProfileSplit: false };
}

export function classifyVehicleCounts(frame: LiveFrame): VehicleCounts {
  let transit = 0, cars = 0;
  for (const vehicle of frame.vehicles ?? []) {
    if (vehicle.offstage) continue;
    if (vehicle.service) {
      transit++;
      continue;
    }
    const parked = !vehicle.to && !vehicle.route && !vehicle.waiting && !vehicle.navigation && Boolean(vehicle.parking || vehicle.place);
    if (!parked) cars++;
  }
  return { transit, cars, total: transit + cars };
}

export function weatherPointOf(weather: LiveWeather | undefined, phase: string | undefined): TimelineWeatherPoint | undefined {
  if (!weather) return undefined;
  const rawTemp = Reflect.get(weather, "temperature");
  const tempC = typeof rawTemp === "number" && Number.isFinite(rawTemp) ? rawTemp : undefined;
  return {
    cloud: weather.cloud,
    rain: weather.rain,
    wind: weather.wind,
    sun: weather.sun,
    wet: weather.wet,
    ...(phase ? { phase } : {}),
    ...(tempC !== undefined ? { tempC } : {}),
  };
}

export function estimateJumpSeconds(deltaTicks: number, supportsCoarse: boolean): number {
  const ticks = Math.max(0, Math.abs(deltaTicks));
  const rate = supportsCoarse ? 1400 : 260;
  return Math.max(0.2, Math.round((ticks / rate) * 10) / 10);
}

export type WeatherIcon = "sun" | "moon" | "cloud" | "rain";

export interface WeatherLabel {
  headline: string;
  /** The sky in a word or two, without the temperature. */
  label: string;
  /** The temperature, only when the engine reports one. */
  temp?: string | undefined;
  detail: string;
  icon: WeatherIcon;
}

export function weatherLabelAt(point: TimelineWeatherPoint | undefined): WeatherLabel {
  if (!point) return { headline: "No weather data", label: "No weather", detail: "Weather inactive in this world", icon: "cloud" };
  const label = weatherText({ cloud: point.cloud, rain: point.rain, wind: point.wind, sun: point.sun, wet: point.wet, direction: 0 }, point.phase);
  const temp = point.tempC !== undefined ? `${Math.round(point.tempC)}°C` : undefined;
  const headline = temp ? `${label} · ${temp}` : label;
  const parts = [`Cloud ${Math.round(point.cloud * 100)}%`, `Wind ${Math.round(point.wind * 100)}%`];
  if (point.rain >= 0.05) parts.push(`Rain ${Math.round(point.rain * 100)}%`);
  const icon: WeatherIcon = point.rain >= 0.25 ? "rain" : point.phase === "night" ? "moon" : point.cloud >= 0.6 ? "cloud" : "sun";
  return { headline, label, temp, detail: parts.join(" · "), icon };
}

export function formatTimeAt(minute: number): string {
  return timeText(wrapMinute(minute));
}
