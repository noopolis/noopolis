// Today's weather: the conditions observed now over a city, read from Open-Meteo's current-weather answer (no key;
// the request carries only the city's public coordinates) and held as the forecast while the scene runs. The
// observation is saved in the design, so a run replays the same weather offline. docs/weather.md, "Today's weather".
import type { SimDeclarations, SimVariable } from "./simfile.ts";

export interface TodayObservation {
  // When it was observed (ISO local time as Open-Meteo gives it) and the WMO weather code.
  at: string; code: number;
  // Cloud cover and its low-level share, 0 to 1; rain and drizzle rates in mm/h; fog 0 to 1.
  cloud: number; low: number; precip: number; drizzle: number; fog: number;
  // The low cloud's base over the ground and how far one sees, in metres.
  ceiling: number; visibility: number;
  // Air: degrees Celsius, relative humidity 0 to 1, wind in m/s and the degrees it blows toward.
  temperature: number; humidity: number; wind: number; direction: number;
}

// The fields the request asks for.
const CURRENT = ["temperature_2m", "relative_humidity_2m", "dew_point_2m", "precipitation", "weather_code", "cloud_cover",
  "cloud_cover_low", "visibility", "wind_speed_10m", "wind_direction_10m"] as const;

// Coordinates rounded to about a kilometre: the city, never a person's place.
export function openMeteoUrl(lat: number, lon: number): string {
  const r = (v: number): string => (Math.round(v * 100) / 100).toFixed(2);
  return "https://api.open-meteo.com/v1/forecast?latitude=" + r(lat) + "&longitude=" + r(lon) + "&current=" + CURRENT.join(",") +
    "&wind_speed_unit=ms&timezone=auto";
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
// Metres the lifting condensation level rises per degree of spread between air and dew point.
const LCL_PER_DEGREE = 125;

// The observation in an Open-Meteo answer, or null when it holds none.
export function todayFromOpenMeteo(answer: unknown): TodayObservation | null {
  const current = answer && typeof answer === "object" ? (answer as { current?: unknown }).current : undefined;
  if (!current || typeof current !== "object") return null;
  const c = current as Record<string, unknown>;
  const n = (key: (typeof CURRENT)[number]): number | undefined => (finite(c[key]) ? c[key] : undefined);
  const temperature = n("temperature_2m"), humidity = n("relative_humidity_2m"), code = n("weather_code");
  if (temperature === undefined || humidity === undefined || code === undefined) return null;
  const dew = n("dew_point_2m") ?? temperature - (100 - humidity) / 5;
  const cloud = clamp((n("cloud_cover") ?? 0) / 100), low = clamp((n("cloud_cover_low") ?? 0) / 100);
  const fogCode = code === 45 || code === 48, drizzleCode = code >= 51 && code <= 57;
  const precip = Math.max(0, n("precipitation") ?? 0);
  const visibility = clamp(n("visibility") ?? (fogCode ? 300 : 20000), 20, 80000);
  const fog = fogCode ? 1 : clamp((1000 - visibility) / 800);
  // A low deck sits at the condensation level of the air under it; fog is that deck on the ground.
  const ceiling = fog >= 0.5 ? 0 : low >= 0.5 ? clamp(LCL_PER_DEGREE * Math.max(0, temperature - dew), 60, 3000) : 3000;
  return {
    at: typeof c["time"] === "string" ? c["time"] : "", code, cloud: Math.max(cloud, low), low,
    precip: drizzleCode ? 0 : precip, drizzle: drizzleCode ? Math.max(0.1, precip) : 0, fog, ceiling, visibility,
    temperature, humidity: clamp(humidity / 100), wind: Math.max(0, n("wind_speed_10m") ?? 0),
    direction: ((n("wind_direction_10m") ?? 0) + 180) % 360,
  };
}

// The weather word a person would use for it.
export type TodayState = "clear" | "hazy" | "overcast" | "drizzle" | "rain" | "fog" | "low cloud";
export function todayState(o: TodayObservation): TodayState {
  if (o.fog >= 0.5) return "fog";
  if (o.precip >= 0.2) return "rain";
  if (o.drizzle > 0) return "drizzle";
  if (o.low >= 0.5 && o.ceiling < 600) return "low cloud";
  if (o.cloud >= 0.8) return "overcast";
  return o.visibility < 8000 ? "hazy" : "clear";
}

const fixed = (initial: number, range: string): SimVariable => ({ scope: "global", initial, range });

// The observation as a weather package that holds still: every level stays where it was observed; with daylight on,
// the sun follows the day through the observed cloud.
export function todayDeclarations(o: TodayObservation, daylight: boolean): Required<SimDeclarations> {
  const rain = 1 - Math.exp(-(o.precip + o.drizzle) / 2.5), sunshine = Math.max(0, 1 - o.cloud - 0.12 * rain) * (1 - 0.7 * o.fog);
  const sun = fixed(daylight ? 0 : sunshine, "0..1");
  if (daylight) sun.derive = { eq: "daylight_light * " + sunshine.toFixed(4) };
  const variables: Record<string, SimVariable> = {
    temperature: fixed(o.temperature, "-40..50"), weather_cloud: fixed(o.cloud, "0..1"), weather_rain: fixed(rain, "0..1"),
    weather_wet: fixed(clamp(rain * 3 + 0.5 * o.fog), "0..1"), weather_sun: sun, weather_wind: fixed(clamp(o.wind / 14), "0..1"),
    weather_direction: fixed(o.direction, "0..360"), weather_fog: fixed(o.fog, "0..1"), weather_deck: fixed(o.low, "0..1"),
    weather_cover: fixed(o.cloud, "0..1"), weather_humidity: fixed(o.humidity, "0..1"), weather_precip: fixed(o.precip, "0..200"),
    weather_drizzle: fixed(o.drizzle, "0..5"), weather_ceiling: fixed(o.ceiling, "0..3000"),
    weather_visibility: fixed(o.visibility, "0..80000"),
  };
  return { variables, generators: {} };
}

// Whether a value read back from a saved design is a whole observation.
export function isTodayObservation(v: unknown): v is TodayObservation {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o["at"] === "string" && ["code", "cloud", "low", "precip", "drizzle", "fog", "ceiling", "visibility", "temperature", "humidity",
    "wind", "direction"].every((key) => finite(o[key]));
}
