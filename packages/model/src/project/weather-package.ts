import type { Forecast } from "./schema.ts";

// A forecast with every field set, as normalizeForecast returns it.
export interface FullForecast { mode: string; pattern: string[]; interval: number; chance: number; [key: string]: unknown }
import type { SimDeclarations, SimGenerator, SimVariable } from "./simfile.ts";

export const skyStates = ["sun", "cloud", "wind", "rain"];
export const defaultForecast: FullForecast = { mode: "scripted", pattern: ["sun", "cloud", "rain", "rain", "wind", "sun"], interval: 3, chance: 35 };
// Each front lasts three simulated hours at the city's five-minute tick.
export const cityForecast: FullForecast = { mode: "scripted", pattern: ["sun", "cloud", "rain", "wind", "sun", "cloud", "wind", "cloud"], interval: 36, chance: 35 };

export function normalizeForecast(input: Forecast = defaultForecast): FullForecast {
  const { mode, pattern, interval, chance } = { ...defaultForecast, ...input } as FullForecast;
  if (!["scripted", "weighted"].includes(mode)) throw Error("Choose a scripted or weighted forecast.");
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

export function weatherDeclarations(input: Forecast, daylight = false): Required<SimDeclarations> {
  const { mode, pattern, interval, chance } = normalizeForecast(input);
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

export function sampleWeather(variables: Record<string, unknown>): Record<string, unknown> | undefined {
  const fields = ["cloud", "rain", "wet", "sun", "wind", "direction"];
  if (!fields.every((field) => Number.isFinite(variables["weather_" + field]))) return undefined;
  return Object.fromEntries(fields.map((field) => [field, variables["weather_" + field]]));
}
