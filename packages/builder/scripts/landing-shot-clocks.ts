// Pure, deterministic independent clock and physical weather evaluation for landing video shots.
// Kept free of Node and DOM APIs so both website builds, unit tests and headless capture share it.
import type { WeatherReading } from "@noopolis/model";
import type { LandingShot, LandingWeatherState } from "./landing-shot-types.ts";

const MINUTES_PER_DAY = 1440;
const BASE_WIND_DIRECTION = 50;
const WET_SUBSTEPS = 32;
const CLOUD_SUBSTEPS = 64;
const WIND_SCALE_MPS = 14;
const CALM_DRIFT_MPS = 1.0;
const EVOLVE_BASE_RATE = 1 / 1050;
const EVOLVE_WIND_FACTOR = 0.6;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const wrap = (value: number, period: number): number => ((value % period) + period) % period;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (t: number): number => {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
};

interface WeatherPresetLevels {
  readonly cloud: number;
  readonly rain: number;
  readonly wind: number;
  readonly fog: number;
  readonly deck: number;
  readonly haze: number;
  readonly drizzle: number;
  readonly ceiling: number;
}

// Physical state targets matching packages/model/src/project/weather-package.ts.
const WEATHER_TARGETS: Record<LandingWeatherState, WeatherPresetLevels> = {
  sun: { cloud: 0.08, rain: 0, wind: 0.12, fog: 0, deck: 0, haze: 0, drizzle: 0, ceiling: 2000 },
  cloud: { cloud: 0.72, rain: 0, wind: 0.24, fog: 0, deck: 0, haze: 0, drizzle: 0, ceiling: 2000 },
  wind: { cloud: 0.34, rain: 0, wind: 0.92, fog: 0, deck: 0, haze: 0, drizzle: 0, ceiling: 2000 },
  rain: { cloud: 0.98, rain: 1.0, wind: 0.60, fog: 0, deck: 0, haze: 0, drizzle: 0, ceiling: 2000 },
  haze: { cloud: 0.15, rain: 0, wind: 0.12, fog: 0, deck: 0, haze: 1.0, drizzle: 0, ceiling: 2000 },
  overcast: { cloud: 1.0, rain: 0, wind: 0.18, fog: 0, deck: 1.0, haze: 0, drizzle: 0, ceiling: 900 },
  drizzle: { cloud: 1.0, rain: 0.15, wind: 0.20, fog: 0, deck: 1.0, haze: 0.35, drizzle: 0.3, ceiling: 350 },
  fog: { cloud: 1.0, rain: 0, wind: 0.10, fog: 1.0, deck: 1.0, haze: 0, drizzle: 0, ceiling: 0 },
  lowcloud: { cloud: 1.0, rain: 0, wind: 0.18, fog: 0, deck: 1.0, haze: 0.5, drizzle: 0, ceiling: 160 },
};

export interface ResolvedLandingClocks {
  readonly simulationSpeed: number;
  readonly daylightStartMinute: number;
  readonly daylightSweepMinutes: number;
  readonly daylightMinutesPerSec: number;
  readonly weatherSpeed: number;
  readonly weatherStates: readonly LandingWeatherState[] | null;
  readonly windTurnDeg: number;
  readonly crossesMidnight: boolean;
  readonly hasIndependentWeather: boolean;
}

export interface CaptureCloudState {
  readonly driftX: number;
  readonly driftZ: number;
  readonly evolve: number;
}

export interface FrameClockSample {
  readonly t: number;
  readonly simSeconds: number;
  readonly daylightMinute: number;
  readonly daylightUnwrappedMinute: number;
  readonly weatherTimeSec?: number;
  readonly weatherSpeed?: number;
  readonly cloudState?: CaptureCloudState;
  readonly weather?: WeatherReading;
}

/** Parses an "HH:MM" clock time string into minutes since midnight [0, 1440). */
export function parseClockMinutesStrict(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) throw Error(`Invalid HH:MM clock time: "${hhmm}"`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Formats minutes since midnight (wrapping modulo 1440) as "HH:MM". */
export function formatClockMinute(minute: number): string {
  const wrapped = Math.round(wrap(minute, MINUTES_PER_DAY)) % MINUTES_PER_DAY;
  const hours = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

/** Resolves effective independent simulation, daylight and weather clocks for one shot. */
export function resolveLandingClocks(shot: LandingShot): ResolvedLandingClocks {
  const simulationSpeed = shot.clocks?.simulationSpeed ?? shot.speed;
  const daylightCfg = shot.clocks?.daylight;
  const daylightStartMinute = parseClockMinutesStrict(daylightCfg?.startTime ?? shot.targetTime);

  let daylightSweepMinutes: number;
  if (daylightCfg?.endTime !== undefined) {
    const endMinute = parseClockMinutesStrict(daylightCfg.endTime);
    daylightSweepMinutes = wrap(endMinute - daylightStartMinute, MINUTES_PER_DAY);
  } else if (daylightCfg?.sweepMinutes !== undefined) {
    daylightSweepMinutes = daylightCfg.sweepMinutes;
  } else if (daylightCfg?.minutesPerSec !== undefined) {
    daylightSweepMinutes = daylightCfg.minutesPerSec * shot.durationSec;
  } else {
    daylightSweepMinutes = shot.lightingSweepMinutes;
  }

  const daylightMinutesPerSec = shot.durationSec > 0 ? daylightSweepMinutes / shot.durationSec : 0;
  const weatherCfg = shot.clocks?.weather;
  const weatherSpeed = weatherCfg?.speed ?? simulationSpeed;
  const weatherStates = weatherCfg?.states ?? null;
  const windTurnDeg = weatherCfg?.windTurnDeg ?? 0;

  return {
    simulationSpeed,
    daylightStartMinute,
    daylightSweepMinutes,
    daylightMinutesPerSec,
    weatherSpeed,
    weatherStates,
    windTurnDeg,
    crossesMidnight: daylightStartMinute + daylightSweepMinutes >= MINUTES_PER_DAY,
    hasIndependentWeather: Boolean(weatherCfg),
  };
}

function sampleLevels(states: readonly LandingWeatherState[], rawT: number): WeatherPresetLevels {
  const t = clamp01(rawT);
  if (states.length === 1) return WEATHER_TARGETS[states[0]!];
  const scaled = t * (states.length - 1);
  const index = Math.min(states.length - 2, Math.floor(scaled));
  const localT = smoothstep(scaled - index);
  const a = WEATHER_TARGETS[states[index]!];
  const b = WEATHER_TARGETS[states[index + 1]!];
  return {
    cloud: lerp(a.cloud, b.cloud, localT),
    rain: lerp(a.rain, b.rain, localT),
    wind: lerp(a.wind, b.wind, localT),
    fog: lerp(a.fog, b.fog, localT),
    deck: lerp(a.deck, b.deck, localT),
    haze: lerp(a.haze, b.haze, localT),
    drizzle: lerp(a.drizzle, b.drizzle, localT),
    ceiling: lerp(a.ceiling, b.ceiling, localT),
  };
}

/**
 * Evaluates a deterministic physical WeatherReading at normalized clip progress t in [0, 1].
 * Both 5-frame preview and full-rate capture produce the exact same reading at matching t.
 */
export function sampleWeatherStates(
  states: readonly LandingWeatherState[],
  rawT: number,
  windTurnDeg = 0,
): WeatherReading {
  const t = clamp01(rawT);
  const current = sampleLevels(states, t);
  const usesAir = states.some((state) => state !== "sun" && state !== "cloud" && state !== "wind" && state !== "rain");

  // Integrate ground wetness causally from t=0 to t across fixed substeps so wet pavement lingers after rain.
  let wet = current.rain > 0.1 && t === 0 ? Math.min(1, current.rain * 0.45) : 0;
  const steps = Math.max(1, Math.round(t * WET_SUBSTEPS));
  for (let i = 1; i <= steps; i++) {
    const sample = sampleLevels(states, (i / steps) * t);
    const sunClear = clamp01(1 - sample.cloud - 0.12 * sample.rain) * (1 - 0.7 * sample.fog);
    const delta = 0.32 * sample.rain - 0.035 - 0.1 * sunClear - 0.035 * sample.wind;
    wet = clamp01(wet + delta * (t / steps) * 8);
  }

  const sun = clamp01(1 - current.cloud - 0.12 * current.rain) * (1 - 0.7 * current.fog);
  const direction = wrap(BASE_WIND_DIRECTION + windTurnDeg * t, 360);
  const reading: WeatherReading = {
    cloud: current.cloud,
    rain: current.rain,
    wet,
    sun,
    wind: current.wind,
    direction,
  };
  if (usesAir) {
    reading.fog = current.fog;
    reading.deck = current.deck;
    reading.haze = current.haze;
    reading.drizzle = current.drizzle;
    reading.ceiling = current.ceiling;
  }
  return reading;
}

function integrateCloudState(
  states: readonly LandingWeatherState[] | null,
  rawT: number,
  durationSec: number,
  weatherSpeed: number,
  windTurnDeg: number,
): CaptureCloudState {
  const t = clamp01(rawT);
  if (t <= 0 || durationSec <= 0 || weatherSpeed <= 0) return { driftX: 0, driftZ: 0, evolve: 0 };
  const totalWeatherSec = t * durationSec * weatherSpeed;
  const du = t / CLOUD_SUBSTEPS;
  const dtSec = totalWeatherSec / CLOUD_SUBSTEPS;
  let driftX = 0;
  let driftZ = 0;
  let evolve = 0;
  for (let i = 0; i < CLOUD_SUBSTEPS; i++) {
    const uMid = (i + 0.5) * du;
    const wind = states ? sampleLevels(states, uMid).wind : WEATHER_TARGETS.sun.wind;
    const dirRad = (wrap(BASE_WIND_DIRECTION + windTurnDeg * uMid, 360) * Math.PI) / 180;
    const speedMps = CALM_DRIFT_MPS + WIND_SCALE_MPS * wind;
    driftX += Math.sin(dirRad) * speedMps * dtSec;
    driftZ += -Math.cos(dirRad) * speedMps * dtSec;
    evolve += EVOLVE_BASE_RATE * (1 + EVOLVE_WIND_FACTOR * wind) * dtSec;
  }
  return { driftX, driftZ, evolve };
}

/** Evaluates all three independent clocks (simulation, daylight, weather) at clip progress t in [0, 1]. */
export function sampleShotFrameClocks(shot: LandingShot, rawT: number): FrameClockSample {
  const t = clamp01(rawT);
  const clocks = resolveLandingClocks(shot);
  const simSeconds = t * shot.durationSec * clocks.simulationSpeed;
  const daylightUnwrappedMinute = clocks.daylightStartMinute + t * clocks.daylightSweepMinutes;
  const daylightMinute = wrap(daylightUnwrappedMinute, MINUTES_PER_DAY);

  if (!clocks.hasIndependentWeather) {
    return { t, simSeconds, daylightMinute, daylightUnwrappedMinute };
  }

  const weatherTimeSec = t * shot.durationSec * clocks.weatherSpeed;
  const weather = clocks.weatherStates
    ? sampleWeatherStates(clocks.weatherStates, t, clocks.windTurnDeg)
    : undefined;
  const cloudState = integrateCloudState(
    clocks.weatherStates,
    t,
    shot.durationSec,
    clocks.weatherSpeed,
    clocks.windTurnDeg,
  );

  return {
    t,
    simSeconds,
    daylightMinute,
    daylightUnwrappedMinute,
    weatherTimeSec,
    weatherSpeed: clocks.weatherSpeed,
    cloudState,
    ...(weather ? { weather } : {}),
  };
}
