// The air between the city and its sky: how far one sees, whether a low deck or fog hangs over it and where its base
// and top are, how much of the sky is cloud, worked out from the weather reading and the city's own air
// (city.json `air`). A pure function of its inputs; sky-radiance.ts and the renderer read it. docs/weather.md, "Sky and air".
import { fullCityAir, type CityAir, type WeatherReading } from "@noopolis/model";

// What the air reads from a weather reading: every field may be missing (weather off reads none).
export type AirWeather = Partial<Pick<WeatherReading, "cloud" | "rain" | "fog" | "cover" | "deck" | "humidity" | "temperature" |
  "drizzle" | "precip" | "ceiling" | "visibility" | "haze">>;

export interface AirLevels {
  // Metres one sees along the ground under any cloud (Koschmieder: extinction 3.912 / visibility).
  visibility: number;
  // Aerosol extinction at 550 nm per metre at the ground and the water droplets' share of it (rain, drizzle, fog
  // scatter white), the aerosol's Angstrom exponent, scattering albedo and mixed-layer height.
  aerosol: number; water: number; angstrom: number; albedo: number; mixing: number;
  // A low deck or fog: its base and top over the ground in metres and how far one sees inside it; null without one.
  ceiling: number | null; top: number; inside: number;
  // How much of the sky is cloud seen from under it, its stratiform share (rain falls from a closed layer), and how dark
  // its base is (0 thin, 1 storm).
  cover: number; deck: number; dark: number;
  // The city's light on the night sky: straight RGB 0 to 1 and its strength.
  glow: readonly [number, number, number]; glowLevel: number;
}

const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
// Extinction per metre for one metre of visibility (contrast threshold 2%).
export const KOSCHMIEDER = 3.912;
// Rayleigh extinction at 550 nm at sea level, per metre.
const RAYLEIGH_550 = 13.558e-6;
// Metres the lifting condensation level rises per degree of dew-point spread.
const LCL_PER_DEGREE = 125;
// A deck lower than this over the ground is a ceiling the city stands under.
const LOW_DECK = 1500;

// Dew point by the Magnus formula, degrees Celsius.
export function dewPoint(temperature: number, humidity: number): number {
  const g = Math.log(clamp(humidity, 0.01, 1)) + 17.62 * temperature / (243.12 + temperature);
  return 243.12 * g / (17.62 - g);
}

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
};

// The air for a weather reading over a city. Without a reading it is the city's clear, dry air.
export function airLevels(weather: AirWeather | null | undefined, city?: CityAir): AirLevels {
  const air = fullCityAir(city), w = weather ?? {};
  const humidity = w.humidity ?? 0.7, haze = clamp(w.haze ?? 0), fog = clamp(w.fog ?? 0), rain = clamp(w.rain ?? 0);
  const drizzle = Math.max(0, w.drizzle ?? 0), cloud = clamp(Math.max(w.cloud ?? 0, fog));
  // The city's dry aerosol swells as the air nears saturation (hygroscopic growth, relative to 70% humidity), and haze
  // thickens it. Rain, drizzle and fog add droplets that scatter every colour alike.
  const swell = Math.sqrt(0.3 / Math.max(0.03, 1 - humidity));
  const dry = Math.max(1e-6, KOSCHMIEDER / (air.visibilityKm * 1000) - RAYLEIGH_550);
  let aerosol = dry * swell * (1 + 2 * haze);
  // Fog's droplets belong to the deck on the ground (inside), not to the open air over and beyond it.
  let water = rain * KOSCHMIEDER / 4000 + drizzle * KOSCHMIEDER / 1500;
  const stated = w.visibility;
  if (stated !== undefined && Number.isFinite(stated) && stated > 0) {
    // A stated visibility wins: the observed extinction, split between aerosol and droplets as the reading suggests.
    const total = KOSCHMIEDER / clamp(stated, 30, 120000) - RAYLEIGH_550, share = water / Math.max(1e-9, aerosol + water);
    aerosol = Math.max(1e-6, total * (1 - share)); water = Math.max(0, total * share);
  }
  const visibility = KOSCHMIEDER / (aerosol + water + RAYLEIGH_550);
  // A deck's base: stated, else the condensation level of humid air under an overcast deck, else fog on the ground.
  let base: number | null = w.ceiling !== undefined && Number.isFinite(w.ceiling) ? Math.max(0, w.ceiling) : null;
  const decked = clamp(w.deck ?? 0), overcast = Math.max(cloud, w.cover ?? 0);
  if (base === null && w.temperature !== undefined && w.humidity !== undefined && decked >= 0.5 && overcast >= 0.75)
    base = clamp(LCL_PER_DEGREE * Math.max(0, w.temperature - dewPoint(w.temperature, w.humidity)), 60, 3000);
  if (fog >= 0.3) base = 0;
  const ceiling = base !== null && base < LOW_DECK ? base : null;
  const top = ceiling === null ? 0 : ceiling === 0 ? 150 + 100 * fog : ceiling + 300 + 300 * decked;
  const inside = ceiling === 0 ? clamp(KOSCHMIEDER / (aerosol + water + Math.max(fog, 0.3) * KOSCHMIEDER / 180), 40, 600) : 60;
  return {
    visibility, aerosol, water, angstrom: air.angstrom, albedo: air.albedo, mixing: air.mixingM,
    ceiling, top, inside, cover: ceiling !== null ? Math.max(overcast, 0.98) : overcast, deck: ceiling !== null ? 1 : Math.max(decked, rain),
    dark: clamp(0.25 * decked + 0.8 * rain + 0.25 * Math.min(1, drizzle / 0.5) + (ceiling !== null && ceiling > 0 ? 0.1 : 0)),
    glow: hexRgb(air.glow), glowLevel: air.glowLevel,
  };
}
