import { wetGround, type WetGround } from "./city-weather-ground.ts";
import { isView, viewWindow, type ViewWindow } from "./city-weather-lattice.ts";
import { rainField, type RainField } from "./city-weather-rain.ts";
import { createSky, type Sky, type SkyFrame, type SkyWeather } from "./city-weather-sky.ts";
import { clamp, seeded, type WeatherScene, type WeatherState, type WeatherStream } from "./city-weather-geometry.ts";
import type { Bounds } from "./scene-camera.ts";

export type { SkyFrame } from "./city-weather-sky.ts";

export interface CityWeatherSurface {
  // left, right, back, front.
  bounds: Bounds;
  ground?: number;
  height?: number;
  roofAt?: ((x: number, z: number) => number | null | undefined) | undefined;
  groundAt?: ((x: number, z: number) => number | null | undefined) | undefined;
  inside?: ((x: number, z: number) => boolean) | undefined;
  land?: ((x: number, z: number) => boolean) | undefined;
  seed?: string;
  // Metres per world unit: sets the clouds' height and size, the puddles' size and how fast rain falls.
  unit?: number;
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
  // Clouds, their shadows, haze and wet darkening.
  sky: SkyFrame | undefined;
}

// Ticks over which the sky catches up with a step in the simulated weather.
const easing = 2;

// All positions and colors are in world space. A stream reuses its storage: the first count vertices are active;
// revision changes when it is rewritten. Rain and puddles follow the camera (an axis view) when one is passed.
export function createCityWeather({ bounds, ground = 0, height = ground, roofAt, groundAt, inside, land, seed = "", unit = 1.75 }: CityWeatherSurface):
  (frame: WeatherFrame | null | undefined, camera?: unknown) => WeatherStreams | null {
  const [left = 0, right = 0, back = 0, front = 0] = bounds;
  const width = Math.max(.1, right - left), depth = Math.max(.1, front - back);
  const span = Math.min(width, depth);
  const floor = groundAt ? (x: number, z: number): number => groundAt(x, z) ?? ground : (): number => ground;
  const within = inside || ((x: number, z: number): boolean => x >= left && x <= right && z >= back && z <= front);
  const scene: WeatherScene = {
    bounds: [left, right, back, front], width, depth, span,
    ceiling: Math.max(ground, height) + clamp(span * .075, .65, 10),
    inside: within, land: land || within,
    groundAt: floor, surfaceAt: roofAt ? (x, z) => roofAt(x, z) ?? floor(x, z) : floor,
  };
  // Parts are built when the weather first needs them.
  let sky: Sky | undefined, rain: RainField | undefined, groundFilm: WetGround | undefined;
  const eased: SkyWeather = { cover: 0, rain: 0, wind: 0, windX: 0, windZ: 0, light: 1, wet: 0, sun: 0 };
  const view: ViewWindow = { x0: 0, z0: 0, x1: 0, z1: 0, across: 0 };
  const result: WeatherStreams = { clouds: undefined, rain: undefined, ground: undefined, sky: undefined };
  const seen = new Float64Array(16);
  let last = NaN, known = false;
  // True when nothing the weather reads changed since the last call.
  function same(values: readonly number[]): boolean {
    let same = known;
    for (let i = 0; i < values.length; i++) if (seen[i] !== values[i]) { same = false; seen[i] = values[i] ?? 0; }
    known = true;
    return same;
  }
  const values: number[] = new Array<number>(15).fill(0);
  function ease(t: number, w: WeatherState, light: number): void {
    const angle = w.direction * Math.PI / 180, wx = Math.sin(angle), wz = -Math.cos(angle), step = t - last;
    const k = step >= 0 && step <= 3 ? 1 - Math.exp(-step / easing) : 1;
    last = t;
    eased.cover += (w.cloud - eased.cover) * k; eased.rain += (w.rain - eased.rain) * k; eased.wind += (w.wind - eased.wind) * k;
    eased.light += (light - eased.light) * k; eased.wet += (w.wet - eased.wet) * k; eased.sun += (w.sun - eased.sun) * k;
    eased.windX += (wx - eased.windX) * k; eased.windZ += (wz - eased.windZ) * k;
    const length = Math.hypot(eased.windX, eased.windZ) || 1;
    eased.windX /= length; eased.windZ /= length;
  }
  return (frame, camera) => {
    const w = frame?.weather;
    if (!w) { last = NaN; known = false; return null; }
    const t = frame.renderTick ?? frame.tick ?? 0, rainT = frame.rainTime ?? t, light = clamp(frame.daylight?.light ?? 1);
    const cam = isView(camera) ? camera : undefined;
    viewWindow(cam, scene.bounds, ground, 0, view);
    values[0] = t; values[1] = rainT; values[2] = light; values[3] = w.cloud; values[4] = w.rain; values[5] = w.sun; values[6] = w.wet;
    values[7] = w.wind; values[8] = w.direction; values[9] = view.x0; values[10] = view.x1; values[11] = view.z0; values[12] = view.z1;
    values[13] = view.across; values[14] = cam?.scale ?? 0;
    if (same(values)) return result;
    ease(t, w, light);
    const angle = w.direction * Math.PI / 180, wx = Math.sin(angle), wz = -Math.cos(angle);
    sky ??= createSky(scene, seeded(seed + "/cloud"), unit);
    if (w.rain >= .015) rain ??= rainField(scene, seeded(seed + "/rain"), unit);
    if (w.wet >= .02 || w.wind > .38) groundFilm ??= wetGround(scene, seeded(seed + "/ground"), unit);
    result.sky = sky.update(t, eased);
    result.rain = w.rain >= .015 && rain ? rain(rainT, w.rain, w.wind, wx, wz, light, view) : undefined;
    result.ground = groundFilm && (w.wet >= .02 || w.wind > .38) ? groundFilm(t, w, light, wx, wz, view, cam?.scale ?? 100) : undefined;
    return result;
  };
}
