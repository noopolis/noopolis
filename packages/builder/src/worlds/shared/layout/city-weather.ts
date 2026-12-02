import { cloudBanks, type CloudBanks } from "./city-weather-clouds.ts";
import { wetGround, type WetGround } from "./city-weather-ground.ts";
import { rainField, type RainField } from "./city-weather-rain.ts";
import { clamp, seeded, type WeatherScene, type WeatherState, type WeatherStream } from "./city-weather-geometry.ts";
import type { Bounds } from "./scene-camera.ts";

export interface CityWeatherSurface {
  // left, right, back, front.
  bounds: Bounds;
  ground?: number;
  height?: number;
  roofAt?: ((x: number, z: number) => number | null | undefined) | undefined;
  groundAt?: ((x: number, z: number) => number | null | undefined) | undefined;
  inside?: ((x: number, z: number) => boolean) | undefined;
  seed?: string;
}

// The part of a live frame the weather reads.
export interface WeatherFrame {
  weather?: WeatherState | null | undefined;
  renderTick?: number | undefined;
  rainTime?: number | undefined;
  tick?: number | undefined;
  daylight?: { light?: number | undefined } | null | undefined;
}

export interface WeatherStreams {
  clouds: WeatherStream | undefined;
  rain: WeatherStream | undefined;
  ground: WeatherStream | undefined;
}

// All positions and colors are in world space. A stream reuses its storage:
// the first count vertices are active; revision changes when it is rewritten.
export function createCityWeather({ bounds, ground = 0, height = ground, roofAt, groundAt, inside, seed = "" }: CityWeatherSurface):
  // The weather lives in world space: a camera passed alongside the frame changes nothing.
  (frame: WeatherFrame | null | undefined, camera?: unknown) => WeatherStreams | null {
  const [left = 0, right = 0, back = 0, front = 0] = bounds;
  const width = Math.max(.1, right - left), depth = Math.max(.1, front - back);
  const span = Math.min(width, depth);
  const floor = groundAt ? (x: number, z: number): number => groundAt(x, z) ?? ground : (): number => ground;
  const scene: WeatherScene = {
    bounds: [left, right, back, front], width, depth, span,
    ceiling: Math.max(ground, height) + clamp(span * .075, .65, 10),
    inside: inside || ((x, z) => x >= left && x <= right && z >= back && z <= front),
    groundAt: floor, surfaceAt: roofAt ? (x, z) => roofAt(x, z) ?? floor(x, z) : floor,
  };
  // Fair, dry weather needs no scene geometry, including on first launch.
  let clouds: CloudBanks | undefined, rain: RainField | undefined, groundFilm: WetGround | undefined;
  let previous: { t: number; rainT: number; light: number; cloud: number; rain: number; sun: number; wet: number; wind: number; direction: number } | null | undefined;
  let result: WeatherStreams | null = null;
  return (frame) => {
    const w = frame?.weather;
    if (!w || (w.cloud <= .11 && w.rain < .015 && w.wet < .02 && w.wind <= .38)) { previous = null; return null; }
    const t = frame.renderTick ?? frame.tick ?? 0, rainT = frame.rainTime ?? t, light = clamp(frame.daylight?.light ?? 1);
    const angle = w.direction * Math.PI / 180;
    if (previous && t === previous.t && rainT === previous.rainT && light === previous.light && w.cloud === previous.cloud &&
      w.rain === previous.rain && w.sun === previous.sun && w.wet === previous.wet &&
      w.wind === previous.wind && w.direction === previous.direction) return result;
    const wx = Math.sin(angle), wz = -Math.cos(angle);
    if (w.cloud > .11) clouds ??= cloudBanks(scene, seeded(seed + "/cloud"));
    if (w.rain >= .015) rain ??= rainField(scene, seeded(seed + "/rain"));
    const masses = w.cloud > .11 && clouds ? clouds.draw(t, w, light, wx, wz) : undefined;
    const drops = w.rain >= .015 && rain ? rain(rainT, w.rain, w.wind, wx, wz, light) : undefined;
    let wet: WeatherStream | undefined;
    if (masses || w.wet >= .02 || w.wind > .38) {
      groundFilm ??= wetGround(scene, seeded(seed + "/ground"));
      wet = groundFilm(t, w, light, wx, wz, masses && clouds ? clouds.banks : []);
    }
    result = masses || drops || wet ? { clouds: masses, rain: drops, ground: wet } : null;
    previous = { t, rainT, light, cloud: w.cloud, rain: w.rain, sun: w.sun, wet: w.wet, wind: w.wind, direction: w.direction };
    return result;
  };
}
