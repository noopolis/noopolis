// The sky a palette lights with: the sun's place, the moon and the air (sky-air.ts) set up for sky-radiance.ts, with
// its few tones worked out once. Palettes are made many times a second while a session plays; a sky whose inputs moved
// less than the eye can tell is the one already made, so the renderer refreshes its table only when the sky changes.
import type { CityAir } from "@noopolis/model";
import { airLevels, type AirLevels, type AirWeather } from "./sky-air.ts";
import { skySun, skyTones, type SkySetup, type SkyTones } from "./sky-radiance.ts";

export interface SkyLight {
  // Equal for skies the eye cannot tell apart.
  key: string;
  setup: SkySetup;
  tones: SkyTones;
}

const kept = new Map<string, SkyLight>();
const keepAtMost = 16;
const step = (v: number | undefined, size: number): string => (v === undefined || !Number.isFinite(v) ? "-" : String(Math.round(v / size)));

export function skyLight(elevation: number, azimuth: number, moon: number, weather: AirWeather | null | undefined, city?: CityAir, lamps = 0): SkyLight {
  const w = weather ?? {};
  const key = [step(elevation, 0.1), step(azimuth, 0.5), step(moon, 0.02), step(w.cloud, 0.01), step(w.rain, 0.01), step(w.fog, 0.01),
    step(w.cover, 0.01), step(w.deck, 0.02), step(w.humidity, 0.01), step(w.temperature, 0.2), step(w.drizzle, 0.01), step(w.ceiling, 5),
    step(w.visibility, 50), step(w.haze, 0.01), city ? JSON.stringify(city) : "", step(lamps, 0.01)].join(" ");
  const found = kept.get(key);
  if (found) return found;
  const air: AirLevels = airLevels(weather, city);
  const setup: SkySetup = { sun: skySun(elevation, azimuth), moon, air, ...(lamps && { lamps }) };
  const made: SkyLight = { key, setup, tones: skyTones(setup) };
  kept.set(key, made);
  for (const oldest of kept.keys()) if (kept.size > keepAtMost) kept.delete(oldest);
  return made;
}
