import { clamp, smooth, type WeatherScene, type WeatherState } from "./city-weather-geometry.ts";
import { weatherMap, type WeatherMap, type WeatherTexels } from "./city-weather-field.ts";
import { landMask } from "./city-weather-shadow.ts";
import type { SunLight } from "./city-lighting.ts";

// The weather as the sky reads it, eased so a tick's step in the simulation never pops a cloud.
export interface SkyWeather {
  cover: number; rain: number; wind: number; windX: number; windZ: number; light: number; wet: number; sun: number; fog: number;
  solar?: SunLight | undefined;
}

// One frame of the sky. The clouds are a layer the GPU draws from a field of evolving noise (three/city-weather-*):
// where the weather map has little cover they are separate cumulus, as it rises they merge into broken cloud and a
// continuous deck with thinner and thicker patches. The noise drifts with the wind and evolves with time, so clouds
// grow, split, merge and dissolve as they move; their shadows are cast from the same field.
export interface SkyFrame {
  revision: number;
  // The cloud layer's base height and depth, in world units, over a domain [x, z, width, depth].
  cloudBase: number;
  cloudDepth: number;
  domain: Float32Array;
  // Cover, rain, deck share, towers and wet ground over the domain (city-weather-field.ts).
  map: WeatherTexels;
  // The noise tile's side in world units and its cells across, how far the wind has carried it ([x, z], wrapped to
  // the tile) and its evolution time (noise units).
  tile: number;
  tileCells: number;
  drift: Float32Array;
  evolve: number;
  // Sunlit tops and shaded bases, straight RGB.
  lit: Float32Array;
  shade: Float32Array;
  // The share of the clouds drawn as a glow that only lightens what lies under it, from none by day to all at night:
  // a night cloud is never darker than the ground it covers, and lit windows and lamps keep their colour through it.
  glow: number;
  // Clouds thin out while the view, in world units across, narrows from fadeFar to fadeNear: the camera drops under them.
  fadeNear: number;
  fadeFar: number;
  // How opaque the clouds get at most: a whole city sees the full sky, a small town a light veil it shows through.
  veil: number;
  // Shadow texels across [x, z, width, depth] on the ground, cast along slope (x, z per unit of height).
  shadowSize: number;
  shadowFrame: Float32Array;
  shadowSlope: Float32Array;
  shadowStrength: number;
  ground: number;
  // Air between the camera and the ground: haze colour and its most (r, g, b, max), its density per world unit of
  // distance, and how dark soaked ground and walls turn (the map says how wet each place is).
  haze: Float32Array;
  hazeDensity: number;
  wet: number;
  // Metres per world unit, for the air's distances and a low deck's height.
  unit: number;
}

// Where the sun stands for every cloud shadow and crown: high, a little to the east and south.
export const sunDirection = [.5, .78, .38] as const;

// How much of the clouds a view shows that is `across` world units wide: none once the camera is under them.
export function skyFade(sky: SkyFrame, across: number): number {
  return smooth(sky.fadeNear, sky.fadeFar, across);
}

// Where the wind has carried the clouds and how far they have evolved, at render time `last` of epoch `epoch`.
export interface SkyClock { driftX: number; driftZ: number; evolve: number; last: number; epoch: number | undefined }

export interface CloudStateOverride {
  readonly driftX: number;
  readonly driftZ: number;
  readonly evolve: number;
}

export interface Sky {
  frame: SkyFrame;
  map: WeatherMap;
  clock: SkyClock;
  // Rewrites the frame for render time t (in ticks); `k` is how far the map moves toward the reading (1: all the way).
  // `tickSeconds` is sim seconds per tick (default 5); `cloudSecPerTick` decouples continuous playback from high sim speeds;
  // `skyEpoch` increments on seeks/restarts so dropped frames at high speed never trigger a deterministic seek snap;
  // within an epoch the clouds only ever move on: a frame up to `backstep` ticks behind the last holds them still.
  update(t: number, weather: SkyWeather, reading: WeatherState, k: number, tickSeconds?: number, cloudSecPerTick?: number, skyEpoch?: number, cloudState?: CloudStateOverride): SkyFrame;
}

// The least a cloud shows at night, straight RGB: a little over the night ground, so the deck still reads.
const nightCloud = [.2, .22, .29] as const;
const wrap = (v: number, period: number): number => v - Math.floor(v / period) * period;
// Ticks a frame may fall behind the last within an epoch (a session reopened after an edit) without a seek.
const backstep = 3;
// Default simulation tick duration in seconds (5s street tick) when callers supply ticks alone.
const DEFAULT_TICK_SECONDS = 5;
// Climate generator surface wind scale (weather_wind = clamp(weather_speed / 14, 0, 1)) plus a light drift floor aloft.
const WIND_SCALE_MPS = 14;
const CALM_DRIFT_MPS = 1.0;
// Fair-weather cumulus lifetime is 10 to 20 min (~900 s typical, ~1050 s calm, ~656 s in gale wind).
const EVOLVE_BASE_RATE = 1 / 1050;
const EVOLVE_WIND_FACTOR = 0.6;
// Real cities draw clouds at full ~260 m radius; miniature dioramas scale drift down in step with their smaller clouds.
const FULL_CITY_CLOUD_RADIUS_M = 220;

// Cloud bases sit about half a kilometre to a kilometre up, cumulus a few hundred metres across; over a world too
// small for that, they keep to a height and size the world can frame. `unit` is metres per world unit. A sky drawn
// again for the same world goes on from the clock of the one before.
export function createSky(scene: WeatherScene, unit: number, from?: SkyClock, riverHaze = false): Sky {
  const { bounds, span, width, depth, ceiling } = scene;
  const cx = (bounds[0] + bounds[1]) / 2, cz = (bounds[2] + bounds[3]) / 2, ground = scene.groundAt(cx, cz);
  const altitude = Math.max(ceiling + span * .03, Math.min(700 / unit, span * .15));
  const radius = Math.max(span * .045, Math.min(260 / unit, span * .085));
  const margin = .22 * span;
  const domain = [bounds[0] - margin, bounds[2] - margin, width + 2 * margin, depth + 2 * margin] as const;
  const map = weatherMap(domain, [cx, cz], unit, landMask(scene, domain));
  const tile = Math.max(domain[2], domain[3]);
  const frame: SkyFrame = {
    revision: 0, cloudBase: ground + altitude, cloudDepth: Math.min(800 / unit, altitude * .8, radius * 1.4), domain: new Float32Array(domain), map,
    tile, tileCells: Math.max(3, Math.round(tile / (radius * 3.2))), drift: new Float32Array(2), evolve: 0,
    lit: new Float32Array(3), shade: new Float32Array(3), glow: 0, fadeNear: Math.max(altitude * 1.6, radius * 8), fadeFar: 0, veil: 1,
    shadowSize: 128, shadowFrame: new Float32Array([bounds[0], bounds[2], width, depth]),
    shadowSlope: new Float32Array([sunDirection[0] / sunDirection[1], sunDirection[2] / sunDirection[1]]), shadowStrength: 0, ground,
    haze: new Float32Array(4), hazeDensity: 0, wet: 0, unit,
  };
  frame.fadeFar = frame.fadeNear * 2.2;
  const dioramaScale = Math.min(1, (radius * unit) / FULL_CITY_CLOUD_RADIUS_M);
  frame.veil = .4 + .6 * dioramaScale;
  const clock: SkyClock = from ? { ...from } : { driftX: 0, driftZ: 0, evolve: 0, last: NaN, epoch: undefined };
  let captureAnchor: { driftX: number; driftZ: number; evolve: number; epoch: number | undefined } | undefined;

  // Visibility runs from tens of kilometres on a clear day to a kilometre or two in heavy rain, a few hundred
  // metres in fog. Rain hazes the air by the map's mean, so a band over one side of the map leaves the other clear.
  function air(w: SkyWeather, storm: number): void {
    const mist = Math.max(clamp(w.wet * 1.25 - .25) * (1 - w.wind) * (1 - .7 * w.sun), w.fog);
    const rain = map.meanRain;
    const metres = Math.max(250, 40000 * (1 - .5 * w.cover) * (1 - .88 * rain) * (1 - .8 * mist) * (1 - .9 * w.fog));
    frame.hazeDensity = 3 * unit / metres;
    const day = w.light, h = frame.haze, solar = w.solar;
    h[0] = .06 + day * (.62 - .16 * storm); h[1] = .08 + day * (.64 - .15 * storm); h[2] = .13 + day * (.66 - .13 * storm);
    if (solar) {
      // Match atmospheric haze and fog colour to golden hour, blue hour and clear sky elevation.
      const g = solar.golden * (1 - .65 * storm), b = solar.blueHour;
      h[0] = clamp(h[0] + .28 * g - .06 * b);
      h[1] = clamp(h[1] + .06 * g + .01 * b);
      h[2] = clamp(h[2] - .16 * g + .14 * b);
    }
    // At night the haze is dark and veils less, so lit windows still carry through it.
    h[3] = Math.min(.8, .12 + .3 * rain + .3 * mist + .3 * w.fog) * (.6 + .4 * w.light);
    frame.wet = map.maxWet > .002 ? .22 : 0;
  }

  function update(t: number, w: SkyWeather, reading: WeatherState, k: number, tickSeconds?: number, cloudSecPerTick?: number, skyEpoch?: number, cloudState?: CloudStateOverride): SkyFrame {
    // A new sky lays its first reading at once, even one that goes on from an earlier sky's clock.
    map.update(reading, frame.revision ? k : 1);
    const simTickSec = tickSeconds !== undefined && Number.isFinite(tickSeconds) && tickSeconds > 0
      ? tickSeconds : DEFAULT_TICK_SECONDS;
    const cloudTickSec = cloudSecPerTick !== undefined && Number.isFinite(cloudSecPerTick) && cloudSecPerTick > 0
      ? cloudSecPerTick : simTickSec;
    // Cloud drift tracks real wind speed in metres per second divided by `unit` (metres per world unit).
    const speedMps = (CALM_DRIFT_MPS + WIND_SCALE_MPS * w.wind) * dioramaScale;
    const speed = speedMps / unit, vx = w.windX * speed, vz = w.windZ * speed;
    const evolveRate = EVOLVE_BASE_RATE * (1 + EVOLVE_WIND_FACTOR * w.wind);
    const c = clock, step = t - c.last;
    if (cloudState) {
      if (!captureAnchor || captureAnchor.epoch !== skyEpoch) {
        const simSec = t * simTickSec;
        captureAnchor = {
          driftX: vx * simSec - (cloudState.driftX * dioramaScale) / unit,
          driftZ: vz * simSec - (cloudState.driftZ * dioramaScale) / unit,
          evolve: evolveRate * simSec - cloudState.evolve,
          epoch: skyEpoch,
        };
      }
      c.driftX = captureAnchor.driftX + (cloudState.driftX * dioramaScale) / unit;
      c.driftZ = captureAnchor.driftZ + (cloudState.driftZ * dioramaScale) / unit;
      c.evolve = captureAnchor.evolve + cloudState.evolve;
      c.last = t;
    } else {
      const continuous = skyEpoch !== undefined
        ? skyEpoch === c.epoch && step >= -backstep
        : step >= 0 && step <= 3;
      if (continuous) {
        const dt = Math.max(0, step) * cloudTickSec;
        c.driftX += vx * dt;
        c.driftZ += vz * dt;
        c.evolve += evolveRate * dt;
        c.last = Math.max(c.last, t);
      } else {
        // First frame, seek, or time jump: place clouds deterministically for this sim time.
        const simSec = t * simTickSec;
        c.driftX = vx * simSec;
        c.driftZ = vz * simSec;
        c.evolve = evolveRate * simSec;
        c.last = t;
      }
    }
    c.epoch = skyEpoch;
    c.driftX = wrap(c.driftX, tile); c.driftZ = wrap(c.driftZ, tile);
    frame.drift[0] = c.driftX; frame.drift[1] = c.driftZ;
    frame.evolve = c.evolve;
    const storm = clamp(w.rain * .72 + w.cover * .28), night = 1 - w.light, dusk = 4 * w.light * night;
    const solar = w.solar;
    const gold = solar ? solar.golden * (1 - .65 * storm) : 0;
    const blue = solar ? solar.blueHour : 0;
    frame.lit[0] = clamp(1 - .16 * storm - .7 * night + .05 * dusk + .22 * gold - .12 * blue);
    frame.lit[1] = clamp(.99 - .16 * storm - .64 * night - .02 * dusk - .04 * gold - .04 * blue);
    frame.lit[2] = clamp(.98 - .12 * storm - .55 * night - .06 * dusk - .26 * gold + .12 * blue);
    frame.shade[0] = clamp(.58 - .3 * storm - .44 * night + .04 * dusk + .06 * gold - .06 * blue);
    frame.shade[1] = clamp(.63 - .3 * storm - .47 * night - .02 * gold);
    frame.shade[2] = clamp(.72 - .28 * storm - .5 * night - .04 * gold + .12 * blue);
    // At night the city's lights catch the cloud bases, and the clouds keep a tone over the night ground's.
    frame.shade[0] += .07 * night * w.cover; frame.shade[1] += .035 * night * w.cover;
    for (let i = 0; i < 3; i++) {
      const floor = night * (nightCloud[i] ?? 0);
      frame.lit[i] = Math.max(frame.lit[i] ?? 0, floor); frame.shade[i] = Math.max(frame.shade[i] ?? 0, floor);
    }
    frame.glow = night;
    if (solar) {
      const [dx, dy, dz] = solar.shadowDirection;
      const climb = Math.max(0.24, dy);
      frame.shadowSlope[0] = dx / climb;
      frame.shadowSlope[1] = dz / climb;
    } else {
      frame.shadowSlope[0] = sunDirection[0] / sunDirection[1];
      frame.shadowSlope[1] = sunDirection[2] / sunDirection[1];
    }
    air(w, storm);
    if (riverHaze) {
      const heat = clamp(((reading.temperature ?? 20) - 16) / 15);
      const humid = clamp(((reading.humidity ?? .65) - .4) * 2);
      const veil = humid * (.25 + .75 * heat) * (1 - w.wind) * (1 - storm) * w.light;
      frame.hazeDensity *= 1 + veil * 1.8;
      frame.haze[0] = clamp(frame.haze[0]! + veil * .14);
      frame.haze[1] = clamp(frame.haze[1]! + veil * .075);
      frame.haze[3] = clamp(frame.haze[3]! + veil * .24);
    }
    // Sharp cloud shadows need a sun between the clouds; an overcast or rainy sky lights the ground evenly.
    const sunUp = solar ? smooth(0, 6, solar.elevation) : w.light;
    frame.shadowStrength = .42 * sunUp * (1 - smooth(.78, .98, map.meanCover)) * (1 - .7 * smooth(.05, .5, map.meanRain));
    frame.revision++;
    return frame;
  }
  return { frame, map, clock, update };
}
