import type { Forecast } from "./schema.ts";
import type { SimDeclarations, SimGenerator, SimVariable } from "./simfile.ts";
import { climatePreset, climatePresets } from "./weather-climate.ts";
import { climateDeclarations } from "./weather-generator.ts";
import type { WeatherCell, WeatherReading } from "./weather-field.ts";

// A forecast with every field set, as normalizeForecast returns it. A climate forecast also names its preset and
// the day of the year (0 = 1 January) the run starts on.
export interface FullForecast { mode: string; pattern: string[]; interval: number; chance: number; preset?: string; day?: number; [key: string]: unknown }

export const skyStates = ["sun", "cloud", "wind", "rain"];
export const forecastModes = ["climate", "scripted", "weighted"];
export const defaultForecast: FullForecast = { mode: "scripted", pattern: ["sun", "cloud", "rain", "rain", "wind", "sun"], interval: 3, chance: 35 };
// Mid-April: a mixed spring day of fronts, showers and sunny spells.
export const DEFAULT_CLIMATE_DAY = 105;
// Cities run the stochastic climate generator.
export const cityForecast: FullForecast = { ...defaultForecast, mode: "climate", preset: "temperate", day: DEFAULT_CLIMATE_DAY };

// Seconds per tick and the local minute at tick 0: the climate generator's calendar.
export interface WeatherClock { tick: number; minute: number }
const defaultClock: WeatherClock = { tick: 300, minute: 420 };

export function normalizeForecast(input: Forecast = defaultForecast): FullForecast {
  const { mode, pattern, interval, chance, preset, day } = { ...defaultForecast, ...input } as FullForecast;
  if (!forecastModes.includes(mode)) throw Error("Choose a climate, scripted or weighted forecast.");
  if (mode === "climate") {
    const id = preset ?? "temperate", start = day ?? DEFAULT_CLIMATE_DAY;
    if (!climatePreset(id)) throw Error("Choose a climate: " + climatePresets.map(p => p.id).join(" or ") + ".");
    if (!Number.isInteger(start) || start < 0 || start > 364) throw Error("Choose a starting day of the year from 0 to 364.");
    return { ...defaultForecast, mode, preset: id, day: start };
  }
  if (!Array.isArray(pattern) || !pattern.length || pattern.length > 32 || pattern.some((sky) => !skyStates.includes(sky)))
    throw Error("Use 1 to 32 forecast steps with sun, cloud, wind or rain.");
  if (!Number.isInteger(interval) || interval < 1 || interval > 1440) throw Error("Choose 1 to 1440 ticks per forecast step.");
  if (!Number.isFinite(chance) || chance < 0 || chance > 100) throw Error("Rain chance must be between 0 and 100.");
  return { mode, pattern, interval, chance };
}

const scalar = (initial = 0, range = "0..1"): SimVariable => ({ scope: "global", initial, range });
const set = (variable: string, set_eq: string): SimGenerator => ({ kind: "deterministic", variable, set_eq });
const temperature = scalar(18, "-10..38");
const drift: SimGenerator = { kind: "stochastic", variable: "temperature", uniform: [-0.5, 0.5] };

export function weatherDeclarations(input: Forecast, daylight = false, clock: WeatherClock = defaultClock): Required<SimDeclarations> {
  const full = normalizeForecast(input), { mode, pattern, interval, chance } = full;
  const preset = climatePreset(full.preset);
  if (mode === "climate" && preset)
    return climateDeclarations(preset, { tick: clock.tick, day: full.day ?? DEFAULT_CLIMATE_DAY, hour: clock.minute / 60, daylight });
  const variables: Record<string, SimVariable> & { weather_sun: SimVariable } = {
    temperature, weather_front: scalar(skyStates.indexOf(pattern[0] as string), "0..3"), weather_roll: scalar(),
    weather_chance: scalar(chance / 100), weather_cloud: scalar(), weather_rain: scalar(),
    weather_wet: scalar(), weather_sun: scalar(1), weather_wind: scalar(0.12), weather_direction: scalar(50, "0..360"),
  };
  const sunshine = "clamp(1 - weather_cloud - 0.12 * weather_rain, 0, 1)";
  if (daylight) variables.weather_sun.derive = { eq: "daylight_light * " + sunshine };
  const phase = "mod(floor(tick / " + interval + "), " + pattern.length + ")";
  const scripted = pattern.map((sky, index) => skyStates.indexOf(sky) + " * (1 - step(0.5, abs(" + phase + " - " + index + ")))").join(" + ");
  const fair = "(1 - weather_chance)";
  const draw = "step(" + fair + " * 0.5, weather_roll) + step(" + fair + " * 0.8, weather_roll) + step(" + fair + ", weather_roll)";
  const forecast = mode === "scripted" ? scripted :
    "lerp(weather_front, " + draw + ", 1 - step(1, mod(tick, " + interval + ")))";
  const is = (front: number) => "(1 - step(0.5, abs(weather_front - " + front + ")))";
  const generators = {
    temperature_drift: drift,
    ...(mode === "weighted" ? {
      weather_00_reset: set("weather_roll", "0"),
      weather_01_draw: { kind: "stochastic", variable: "weather_roll", uniform: [0, 1] },
    } : {}),
    weather_02_forecast: set("weather_front", forecast),
    weather_03_clouds: set("weather_cloud", "lerp(weather_cloud, 0.08 + 0.64 * " + is(1) + " + 0.26 * " + is(2) + " + 0.9 * " + is(3) + ", 0.55)"),
    weather_04_rain: set("weather_rain", "lerp(weather_rain, " + is(3) + ", 0.78)"),
    ...(!daylight && { weather_05_sun: set("weather_sun", sunshine) }),
    weather_06_wind: set("weather_wind", "lerp(weather_wind, 0.12 + 0.12 * " + is(1) + " + 0.8 * " + is(2) + " + 0.48 * " + is(3) + ", 0.45)"),
    weather_07_direction: set("weather_direction", "mod(weather_direction + 1 + 9 * weather_wind, 360)"),
    weather_08_ground: { kind: "deterministic", variable: "weather_wet", delta_eq: "0.32 * weather_rain - 0.035 - 0.1 * weather_sun - 0.035 * weather_wind" },
  };
  return { variables, generators };
}

const levels = ["cloud", "rain", "wet", "sun", "wind", "direction"] as const;
const extras = ["fog", "gust", "deck", "cover", "humidity", "precip", "drizzle"] as const;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

// The weather a sample carries: the six levels every forecast writes, and what the climate generator adds
// (fog, gusts, the cloud deck, air, the rain rate, the front and the shower cells). Undefined without the six levels.
export function sampleWeather(variables: Record<string, unknown>): WeatherReading | undefined {
  const value = (name: string): number | undefined => {
    const v = variables["weather_" + name];
    return finite(v) ? v : undefined;
  };
  const [cloud, rain, wet, sun, wind, direction] = levels.map(value);
  if (cloud === undefined || rain === undefined || wet === undefined || sun === undefined || wind === undefined || direction === undefined) return undefined;
  const reading: WeatherReading = { cloud, rain, wet, sun, wind, direction };
  for (const key of extras) {
    const v = value(key);
    if (v !== undefined) reading[key] = v;
  }
  if (finite(variables.temperature) && reading.precip !== undefined) reading.temperature = variables.temperature;
  const [heading, edge, width, rate] = ["heading", "edge", "width", "rate"].map(key => value("front_" + key));
  if (heading !== undefined && edge !== undefined && width !== undefined && rate !== undefined) reading.front = { heading, edge, width, rate };
  const cells: WeatherCell[] = [];
  for (let i = 0; ; i++) {
    const [x, z, radius, cellRate] = ["x", "z", "radius", "rate"].map(key => value("cell" + i + "_" + key));
    if (x === undefined || z === undefined || radius === undefined || cellRate === undefined) break;
    cells.push({ x, z, radius, rate: cellRate });
  }
  if (cells.length) reading.cells = cells;
  return reading;
}
