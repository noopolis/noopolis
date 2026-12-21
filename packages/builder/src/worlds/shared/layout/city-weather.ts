import { wetGround, type WetGround } from "./city-weather-ground.ts";
import { isView, viewWindow, type ViewWindow } from "./city-weather-lattice.ts";
import { rainField, type RainField } from "./city-weather-rain.ts";
import { createSky, type CloudStateOverride, type Sky, type SkyFrame, type SkyWeather } from "./city-weather-sky.ts";
import { clamp, seeded, type WeatherScene, type WeatherState, type WeatherStream } from "./city-weather-geometry.ts";
import type { SunLight } from "./city-lighting.ts";
import type { Bounds } from "./scene-camera.ts";

export type { SkyFrame } from "./city-weather-sky.ts";

export interface CityWeatherSurface {
  riverHaze?: boolean;
  // left, right, back, front.
  bounds: Bounds;
  ground?: number;
  height?: number;
  roofAt?: ((x: number, z: number) => number | null | undefined) | undefined;
  groundAt?: ((x: number, z: number) => number | null | undefined) | undefined;
  inside?: ((x: number, z: number) => boolean) | undefined;
  land?: ((x: number, z: number) => boolean) | undefined;
  seed?: string;
  // The world this sky belongs to. A view drawn again for it, as every design edit does, goes on with its clouds where
  // the last view left them instead of placing them afresh.
  keep?: string | undefined;
  // Metres per world unit: sets the clouds' height and size, the puddles' size and how fast rain falls.
  unit?: number;
}

// The part of a live frame the weather reads.
export interface WeatherFrame {
  weather?: WeatherState | null | undefined;
  renderTick?: number | undefined;
  rainTime?: number | undefined;
  cloudSecPerTick?: number | undefined;
  tickSeconds?: number | undefined;
  skyEpoch?: number | undefined;
  weatherSnap?: boolean | undefined;
  cloudState?: CloudStateOverride | undefined;
  tick?: number | undefined;
  daylight?: { light?: number | undefined } | null | undefined;
  sun?: SunLight | undefined;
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

// A world's sky between views: its clouds and the levels they ease toward, kept for the few worlds open last.
interface KeptSky { shape: string; sky: Sky; eased: SkyWeather; last: number }
const keptSkies = new Map<string, KeptSky>();
const keepAtMost = 4;

// The sky a view of the world `keep` draws: the last view's when the sky spans the same ground, else a new one that
// goes on from where the wind carried the last one's clouds.
function keptSky(keep: string | undefined, shape: string, make: (from?: Sky) => Sky): KeptSky {
  const before = keep ? keptSkies.get(keep) : undefined;
  if (before?.shape === shape) return before;
  const eased: SkyWeather = before ? { ...before.eased } : { cover: 0, rain: 0, wind: 0, windX: 0, windZ: 0, light: 1, wet: 0, sun: 0, fog: 0 };
  const kept: KeptSky = { shape, sky: make(before?.sky), eased, last: before?.last ?? NaN };
  if (!keep) return kept;
  keptSkies.delete(keep);
  keptSkies.set(keep, kept);
  for (const oldest of keptSkies.keys()) if (keptSkies.size > keepAtMost) keptSkies.delete(oldest);
  return kept;
}

// What the weather reads from a reading besides its six levels, in a fixed order, for the change check.
function readingValues(w: WeatherState, values: number[], from: number): void {
  let k = from;
  const put = (v: number | undefined): void => { values[k++] = v ?? -1; };
  put(w.fog); put(w.gust); put(w.deck); put(w.cover); put(w.drizzle);
  put(w.front?.heading); put(w.front?.edge); put(w.front?.width); put(w.front?.rate);
  let a = 0, b = 0;
  const cells = w.cells;
  if (cells) for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (!c) continue;
    a += (c.x * 7.31 + c.z * 3.17 + c.radius * 1.93 + c.rate) * (i + 1);
    b += c.x * c.z + c.radius * c.rate * (i + 2);
  }
  put(cells?.length ?? 0); put(a); put(b);
}

// Gusts swing the rain's slant over a few seconds, around the mean wind.
const gusting = (w: WeatherState, seconds: number): number =>
  clamp(w.wind * (1 + (w.gust ?? 0) * .7 * Math.max(-.4, Math.sin(seconds * .9) + .45 * Math.sin(seconds * 2.3 + 1))));

// All positions and colors are in world space. A stream reuses its storage: the first count vertices are active;
// revision changes when it is rewritten. Rain and puddles follow the camera (an axis view) when one is passed.
export function createCityWeather({ bounds, ground = 0, height = ground, roofAt, groundAt, inside, land, seed = "", keep, unit = 1.75, riverHaze = false }: CityWeatherSurface):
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
  let state: KeptSky | undefined, rain: RainField | undefined, groundFilm: WetGround | undefined;
  const sky = (): KeptSky => state ??= keptSky(keep, [...scene.bounds, scene.ceiling, unit, riverHaze].join(), (from) => createSky(scene, unit, from?.clock, riverHaze));
  const view: ViewWindow = { x0: 0, z0: 0, x1: 0, z1: 0, across: 0 };
  // The levels the puddles and leaves read: the wettest ground and rain on the map, the wind and sun.
  const levels: WeatherState = { cloud: 0, rain: 0, wet: 0, sun: 0, wind: 0, direction: 0 };
  const result: WeatherStreams = { clouds: undefined, rain: undefined, ground: undefined, sky: undefined };
  const seen = new Float64Array(riverHaze ? 36 : 34);
  let known = false;
  // True when nothing the weather reads changed since the last call.
  function same(values: readonly number[]): boolean {
    let same = known;
    for (let i = 0; i < values.length; i++) if (seen[i] !== values[i]) { same = false; seen[i] = values[i] ?? 0; }
    known = true;
    return same;
  }
  const values: number[] = new Array<number>(seen.length).fill(0);
  // Eases the levels toward a reading; the share of the way they moved (1 after a jump in time).
  function ease(t: number, w: WeatherState, light: number, epoch: number | undefined, snap = false): number {
    const kept = sky(), eased = kept.eased;
    const angle = w.direction * Math.PI / 180, wx = Math.sin(angle), wz = -Math.cos(angle), step = t - kept.last;
    // A frame a little behind the last (a view drawn again, a session reopened after an edit) holds the levels.
    const sameEpoch = epoch === kept.sky.clock.epoch;
    const behind = !snap && epoch !== undefined && sameEpoch && step < 0 && step >= -3;
    const k = snap ? 1 : behind ? 0 : sameEpoch && step >= 0 && step <= 3 ? 1 - Math.exp(-step / easing) : 1;
    if (!behind) kept.last = t;
    eased.cover += (w.cloud - eased.cover) * k; eased.rain += (w.rain - eased.rain) * k; eased.wind += (w.wind - eased.wind) * k;
    eased.light += (light - eased.light) * k; eased.wet += (w.wet - eased.wet) * k; eased.sun += (w.sun - eased.sun) * k;
    eased.fog += ((w.fog ?? 0) - eased.fog) * k;
    eased.windX += (wx - eased.windX) * k; eased.windZ += (wz - eased.windZ) * k;
    const length = Math.hypot(eased.windX, eased.windZ) || 1;
    eased.windX /= length; eased.windZ /= length;
    return k;
  }
  return (frame, camera) => {
    const w = frame?.weather;
    if (!w) { if (state) state.last = NaN; known = false; return null; }
    const t = frame.renderTick ?? frame.tick ?? 0, rainT = frame.rainTime ?? t, light = clamp(frame.daylight?.light ?? 1);
    const cam = isView(camera) ? camera : undefined;
    viewWindow(cam, scene.bounds, ground, 0, view);
    values[0] = t; values[1] = rainT; values[2] = light; values[3] = w.cloud; values[4] = w.rain; values[5] = w.sun; values[6] = w.wet;
    values[7] = w.wind; values[8] = w.direction; values[9] = view.x0; values[10] = view.x1; values[11] = view.z0; values[12] = view.z1;
    values[13] = view.across; values[14] = cam?.scale ?? 0;
    readingValues(w, values, 15);
    values[27] = frame.sun?.elevation ?? -999;
    values[28] = frame.sun?.azimuth ?? -999;
    values[29] = frame.sun?.golden ?? -1;
    values[30] = frame.skyEpoch ?? -1;
    values[31] = frame.cloudState?.driftX ?? -1e9;
    values[32] = frame.cloudState?.driftZ ?? -1e9;
    values[33] = frame.cloudState?.evolve ?? -1e9;
    if (riverHaze) { values[34] = w.humidity ?? .65; values[35] = w.temperature ?? 20; }
    if (same(values)) return result;
    const k = ease(t, w, light, frame.skyEpoch, Boolean(frame.weatherSnap)), { sky: clouds, eased } = sky();
    eased.solar = frame.sun;
    result.sky = clouds.update(t, eased, w, k, frame.tickSeconds, frame.cloudSecPerTick, frame.skyEpoch, frame.cloudState);
    const map = clouds.map, wind = gusting(w, rainT), angle = w.direction * Math.PI / 180, wx = Math.sin(angle), wz = -Math.cos(angle);
    const raining = map.maxRain >= .015, wet = map.maxWet;
    if (raining) rain ??= rainField(scene, seeded(seed + "/rain"), unit);
    if (wet >= .02 || w.wind > .38) groundFilm ??= wetGround(scene, seeded(seed + "/ground"), unit);
    result.rain = raining && rain ? rain(rainT, map.maxRain, wind, wx, wz, light, view, map.rainAt) : undefined;
    if (groundFilm && (wet >= .02 || w.wind > .38)) {
      levels.wet = wet; levels.wind = w.wind; levels.sun = w.sun; levels.rain = w.rain;
      result.ground = groundFilm(t, levels, light, wx, wz, view, cam?.scale ?? 100, map.wetAt);
    } else result.ground = undefined;
    return result;
  };
}
