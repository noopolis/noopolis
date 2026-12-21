import assert from "node:assert/strict";
import { test } from "vitest";
import { createCityWeather, type CityWeatherSurface, type SkyFrame, type WeatherFrame, type WeatherStreams } from "./city-weather.ts";
import { rainImpact } from "./city-weather-rain.ts";
import { skyFade } from "./city-weather-sky.ts";
import { sceneCamera } from "./scene-camera.ts";
import type { WeatherState, WeatherStream } from "./city-weather-geometry.ts";

const scene: CityWeatherSurface & { seed: string } = { bounds: [-16, 16, -14, 14], ground: .2, height: 4.2, seed: "test-quay" };
const fair: WeatherState = { cloud: .08, rain: 0, sun: .9, wet: 0, wind: .12, direction: 80 };
const frame = (values: Partial<WeatherState>, renderTick = 3.45, light = .9): WeatherFrame & { weather: WeatherState; renderTick: number } =>
  ({ renderTick, weather: { ...fair, ...values }, daylight: { light } });
const need = <T>(value: T | null | undefined): T => {
  assert.ok(value);
  return value;
};
const snapshot = (streams: WeatherStreams | null | undefined): Record<string, Float32Array> => {
  const out: Record<string, Float32Array> = {};
  for (const key of ["clouds", "rain", "ground"] as const) {
    const s = streams?.[key];
    if (s) out[key] = s.data.slice(0, s.count * 7);
  }
  return out;
};
// x, y, z, r, g, b, alpha.
type Vertex = [number, number, number, number, number, number, number];
function points(stream: WeatherStream): Vertex[] {
  const d = stream.data;
  return Array.from({ length: stream.count }, (_, i): Vertex => {
    const k = 7 * i;
    return [d[k] ?? 0, d[k + 1] ?? 0, d[k + 2] ?? 0, d[k + 3] ?? 0, d[k + 4] ?? 0, d[k + 5] ?? 0, d[k + 6] ?? 0];
  });
}

// Amsterdam's old centre: 1,700 units across at 2.4 m a unit.
const city: CityWeatherSurface & { seed: string } = { bounds: [-850, 850, -700, 700], ground: 0, height: 30, seed: "amsterdam", unit: 2.4 };
// The map's bytes over land: cover, rain, deck share, tower.
const channel = (sky: SkyFrame, c: number): number[] => Array.from({ length: sky.map.size ** 2 }, (_, k) => (sky.map.air[k * 4 + c] ?? 0) / 255);
const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);

test("river haze follows heat and humidity on a still day", () => {
  const river = createCityWeather({ ...scene, riverHaze: true });
  const moist = frame({ humidity: .9, temperature: 31 });
  const dry = need(river(frame({ humidity: .4, temperature: 31 }))?.sky).hazeDensity;
  assert.equal(need(createCityWeather(scene)(moist)?.sky).hazeDensity, dry);
  const summer = need(river(moist)?.sky).hazeDensity;
  assert.ok(summer > dry);
  assert.ok(need(river(frame({ humidity: .9, temperature: 12 }))?.sky).hazeDensity < summer);
});

test("the cloud layer sits hundreds of metres up over a city, with sunlit tops over shaded bases", () => {
  const sky = need(createCityWeather(city)(frame({ cloud: .72 }, 40))?.sky);
  assert.ok(sky.cloudBase * 2.4 > 450 && sky.cloudBase * 2.4 < 900, "cloud bases sit at a fair-weather cumulus height");
  assert.ok(sky.cloudDepth * 2.4 > 200 && sky.cloudDepth * 2.4 < 800, "a few hundred metres of cloud");
  assert.ok((sky.lit[1] ?? 0) > (sky.shade[1] ?? 0) + .2, "tops are lighter than bases");
  assert.ok(sky.tile >= sky.domain[2]! && sky.tileCells >= 3, "the noise tiles no closer than the map");
  // Cover is the reading's everywhere; the clouds thin out past the map's edge, where there is no land.
  assert.ok(channel(sky, 0).every((c) => c > .7 && c < .74));
  const land = Array.from({ length: sky.map.size ** 2 }, (_, k) => sky.map.wet[k * 2 + 1] ?? 0);
  assert.ok(Math.min(...land) < 25 && Math.max(...land) > 230);
  // A small grid world keeps its clouds in frame: just above the roofs.
  const small = need(createCityWeather({ ...scene, height: 4.2 })(frame({ cloud: .72 }, 40))?.sky);
  assert.ok(small.cloudBase > 4.2 && small.cloudBase + small.cloudDepth < 4.2 + 16);
  // Rain brings darker cloud, a thicker haze and wet ground.
  const rain = need(createCityWeather(city)(frame({ cloud: .98, rain: 1, sun: .1, wet: .8 }, 40))?.sky);
  assert.ok((rain.lit[0] ?? 0) < (sky.lit[0] ?? 0) && rain.haze[3]! > sky.haze[3]! && rain.hazeDensity > sky.hazeDensity);
  assert.ok(rain.wet > 0 && sky.wet === 0 && rain.shadowStrength < sky.shadowStrength, "an overcast, rainy sky lights the ground evenly");
  // Fog thickens the haze.
  const fog = need(createCityWeather(city)(frame({ cloud: .5, fog: .9 }, 40))?.sky);
  assert.ok(fog.hazeDensity > 5 * sky.hazeDensity && fog.haze[3]! > sky.haze[3]!);
});

test("as cover rises the sky turns from cumulus to a deck; a reading's deck share leads, without one cover decides", () => {
  const deck = (values: Partial<WeatherState>): number => mean(channel(need(createCityWeather(city)(frame(values, 40))?.sky), 2));
  assert.ok(deck({ cloud: .3 }) < .02, "fair cumulus");
  assert.ok(deck({ cloud: .75 }) > .1 && deck({ cloud: .75 }) < .6, "broken cloud, partly layered");
  assert.ok(deck({ cloud: .98 }) > .9, "overcast is a deck");
  assert.ok(Math.abs(deck({ cloud: .5, deck: .9 }) - .9) < .02 && deck({ cloud: .98, deck: .1 }) < .12, "the climate's deck share wins");
});

test("clouds follow a step in the weather without popping, and thin out as the camera drops under them", () => {
  const forecast = createCityWeather(city);
  let previous: Uint8Array | null = null, worst = 0;
  // About a frame apart at a fast playback speed; the simulation steps cover from fair to cloudy at tick 50.
  for (let t = 40; t < 70; t += .02) {
    const sky = need(forecast(frame({ cloud: t < 50 ? .08 : .72, wind: .4 }, t))?.sky);
    if (previous) for (let i = 0; i < sky.map.air.length; i++) worst = Math.max(worst, Math.abs((sky.map.air[i] ?? 0) - (previous[i] ?? 0)));
    previous = sky.map.air.slice();
  }
  assert.ok(worst <= 4, "no frame thickens or clears a patch of sky at once: " + worst);
  assert.ok(Math.abs(mean(channel(need(forecast(frame({ cloud: .72 }, 70.02))?.sky), 0)) - mean(channel(need(createCityWeather(city)(
    frame({ cloud: .72 }, 70))?.sky), 0))) < .01, "and lands on the new cover");
  const sky = need(forecast(frame({ cloud: .72 }, 90))?.sky);
  assert.equal(skyFade(sky, sky.fadeNear * .9), 0, "close in, the camera is under the clouds");
  assert.equal(skyFade(sky, sky.fadeFar * 1.1), 1);
  for (let a = sky.fadeNear; a < sky.fadeFar; a += 5) assert.ok(skyFade(sky, a + 5) - skyFade(sky, a) < .05, "zooming fades them smoothly");
  assert.ok(sky.fadeNear * 2.4 > 400, "a street-level view of the city is clear of cloud");
});

test("clouds ride the wind and evolve with time", () => {
  const forecast = createCityWeather(city);
  const at = (t: number, direction: number): [number, number, number] => {
    const sky = need(forecast(frame({ cloud: .5, wind: .6, direction }, t))?.sky);
    return [sky.drift[0] ?? 0, sky.drift[1] ?? 0, sky.evolve];
  };
  // The drift wraps around the noise tile.
  const tile = need(forecast(frame({ cloud: .5 }, 1))?.sky).tile, moved = (a: number, b: number): number => {
    const d = b - a - Math.round((b - a) / tile) * tile;
    return Math.abs(d) < 1e-3 ? 0 : d;
  };
  const [x0, z0, e0] = at(10, 90), [x1, z1, e1] = at(11, 90);
  assert.ok(moved(x0, x1) > 0 && moved(z0, z1) === 0 && e1 > e0, "an east wind carries the field east and it keeps changing");
  const [xa, za] = at(30, 180), [xb, zb] = at(31, 180);
  assert.ok(moved(za, zb) > 0 && moved(xa, xb) === 0, "a wind toward the south carries it south");
});

test("weather moves in world space, reuses scratch on orbit and returns exactly to a previous observation", () => {
  const forecasts = createCityWeather(scene), storm = frame({ cloud: .91, rain: 1, wind: .83, wet: .77 });
  const skyOf = (streams: WeatherStreams): number[] => {
    const sky = need(streams.sky);
    return [...sky.drift, sky.evolve, ...sky.map.air, ...sky.map.wet, ...sky.haze, sky.shadowStrength];
  };
  const held = need(forecasts(storm));
  const saved: Record<string, unknown> = { ...snapshot(held), sky: skyOf(held) };
  const revisions = [held.sky, held.rain, held.ground].map(s => s?.revision);
  const orbited = forecasts(structuredClone(storm), { yaw: 2.2, zoom: 14, w: 390, h: 780 });
  assert.equal(orbited, held);
  assert.deepEqual([orbited?.sky, orbited?.rain, orbited?.ground].map(s => s?.revision), revisions);
  const moving = need(forecasts({ ...storm, renderTick: storm.renderTick+.2 }));
  assert.equal(moving, held, "one result, its streams rewritten in place");
  assert.notDeepEqual(snapshot(moving).rain, saved["rain"]);
  assert.notDeepEqual(skyOf(moving), saved["sky"]);
  assert.deepEqual(snapshot(forecasts(frame({}, 77))), {});
  const back = need(forecasts(storm));
  assert.deepEqual({ ...snapshot(back), sky: skyOf(back) }, saved);
  const fresh = need(createCityWeather(scene)(storm));
  assert.deepEqual({ ...snapshot(fresh), sky: skyOf(fresh) }, saved);
  assert.notDeepEqual(snapshot(createCityWeather({ ...scene,seed: "inlet" })(storm)).rain, saved["rain"]);
});

test("slanting rain meets the first upstream roof or wall even when its nominal ground hit is in the open", () => {
  const roof = (x: number, z: number): number => x > 1.2 && x < 2.3 && Math.abs(z) < 2 ? 5 : .2;
  assert.equal(roof(4,0), .2);
  const intercepted = rainImpact(4,0,.2,11,.5,0,roof);
  assert.ok(intercepted >= 5 && intercepted < 5.03);
  assert.ok(rainImpact(4,0,.2,11,-.5,0,roof) < .23);
  const side = rainImpact(3,0,0,12,.5,0,(x,z) => x > -1 && x < .5 && Math.abs(z)<1 ? 10 : 0);
  assert.ok(Math.abs(side-8) < .015);
  const model = createCityWeather({ ...scene,height: 5,roofAt: roof });
  for (let i = 0; i < 7; i++) {
    const p = points(need(need(model(frame({rain: 1, wind: 1, direction: 90},i*.15))).rain));
    for (let j = 0; j < p.length; j += 2) {
      const tail = p[j], head = p[j+1];
      assert.ok(tail && head);
      assert.ok(tail[1] > head[1] && tail[0] < head[0]);
      assert.ok(Math.abs(tail[2]-head[2]) < 1e-5);
      for (const f of [0,.25,.5,.75,1]) {
        const [px, py, pz] = tail.slice(0,3).map((v,k) => v + ((head[k] ?? 0)-v)*f);
        assert.ok((py ?? 0) >= roof(px ?? 0, pz ?? 0));
      }
    }
  }
});

test("wet patches follow the actual terrain, dry up and leave a clear sky with only windborne leaves", () => {
  let reads = 0;
  const groundAt = (x: number, z: number): number => { reads++; return .02*x + .009*z; };
  const roofAt = (x: number, z: number): number => Math.abs(x)<3 && Math.abs(z)<3 ? 4.2 : groundAt(x,z);
  const picture = createCityWeather({ ...scene,groundAt,roofAt });
  const clear = need(picture(frame({})));
  assert.equal(clear.ground, undefined); assert.equal(clear.rain, undefined);
  assert.ok(reads < 3, "a dry, calm sky reads no ground");
  const wet = points(need(need(picture(frame({wet: .9}))).ground)), dry = points(need(need(picture(frame({wet: .25}))).ground));
  assert.ok(wet.length > dry.length);
  for (const [x,y,z] of wet) {
    assert.ok(Math.abs(y-groundAt(x,z)-.029) < 1e-5);
    assert.ok(y > roofAt(x,z));
  }
  assert.equal(picture(frame({wet: 0}))?.ground, undefined);
  const gust = need(picture(frame({wind: .9})));
  assert.equal(gust.clouds, undefined); assert.equal(gust.rain,undefined);
  const leaves = snapshot(gust).ground;
  assert.ok(leaves?.length && [...leaves].every(Number.isFinite));
  assert.notDeepEqual(snapshot(picture(frame({wind: .9},4))).ground, leaves);
});

test("rain falls at realistic real-time terminal velocity (7-12 m/s) at 1x regardless of tick length", () => {
  const metersPerUnit = 1.75;
  const rainScene: CityWeatherSurface & { seed: string } = { bounds: [-20, 20, -14, 14], ground: .2, height: 5, seed: "rain-1x" };
  const forecast = createCityWeather(rainScene);
  const dt = 0.05; // 50ms real-time step (at 1x, rainTime advances 1.0s per real second)
  const f0 = points(need(forecast({ tick: 0, renderTick: 0, rainTime: 0, weather: { ...fair, rain: 1, cloud: .9, wind: 0 }, daylight: { light: .9 } })?.rain));
  const f1 = points(need(forecast({ tick: 0, renderTick: dt / 15, rainTime: dt, weather: { ...fair, rain: 1, cloud: .9, wind: 0 }, daylight: { light: .9 } })?.rain));
  const key = (v: Vertex): string => `${v[0].toFixed(4)},${v[2].toFixed(4)}`;
  const heads0 = new Map<string, number>();
  for (let i = 1; i < f0.length; i += 2) {
    const v = f0[i];
    if (v) heads0.set(key(v), v[1]);
  }
  const speedsMps: number[] = [];
  for (let i = 1; i < f1.length; i += 2) {
    const v = f1[i];
    if (!v) continue;
    const y0 = heads0.get(key(v));
    if (y0 === undefined) continue;
    const dy = y0 - v[1];
    // Exclude drops that wrapped around the column or hit the ground during dt.
    if (dy > 0.05 && dy < 1.5 && v[1] > 0.5) speedsMps.push((dy / dt) * metersPerUnit);
  }
  assert.ok(speedsMps.length >= 20, "expected plenty of mid-air raindrops to measure");
  speedsMps.sort((a, b) => a - b);
  const medianMps = speedsMps[Math.floor(speedsMps.length / 2)] ?? 0;
  assert.ok(medianMps >= 6.5 && medianMps <= 12.5, `expected realistic rain fall speed 6.5-12.5 m/s, got ${medianMps.toFixed(2)} m/s`);
});

test("rain reads at every zoom: about as many streaks of about the same screen length from the whole city to one street", () => {
  const forecast = createCityWeather(city), storm = frame({ cloud: .98, rain: .9, wind: .3 }, 20);
  const seen = [1, 4, 16].map((zoom) => {
    const camera = sceneCamera(city.bounds, 30, { yaw: .6, tilt: .7, zoom, orbitPan: { x: 0, y: 0 } }, 1200, 800);
    const p = points(need(need(forecast(storm, camera)).rain));
    let length = 0, streaks = 0;
    for (let i = 0; i + 1 < p.length; i += 2) {
      const a = camera.project(p[i] ?? []), b = camera.project(p[i + 1] ?? []);
      if (a.x < 0 || a.x > 1200 || a.y < 0 || a.y > 800) continue;
      streaks++;
      length += Math.hypot(a.x - b.x, a.y - b.y);
    }
    return { streaks, length: length / streaks };
  });
  for (const { streaks, length } of seen) {
    assert.ok(streaks > 250 && streaks < 1600, "streaks on screen: " + streaks);
    assert.ok(length > 4 && length < 40, "streak length in pixels: " + length);
  }
});

test("clouds drift at physical wind speed independent of map span, morph over 10-20 min, cap at 5m speed, and stay deterministic on seek", () => {
  const unit = 2.5;
  const berlin: CityWeatherSurface & { seed: string } = { bounds: [-1192, 644, -784, 561], ground: 0, height: 12, seed: "berlin", unit };
  const tokyo: CityWeatherSurface & { seed: string } = { bounds: [-766, 505, -877, 603], ground: 0, height: 12, seed: "tokyo", unit };
  const paris: CityWeatherSurface & { seed: string } = { bounds: [-2071, 1051, -1163, 742], ground: 0, height: 12, seed: "paris", unit };
  const measureDriftMps = (surface: CityWeatherSurface, wind: number, cloudSecPerTick?: number): { mps: number; evolvePerSec: number } => {
    const forecast = createCityWeather(surface);
    const weather: WeatherState = { cloud: .5, rain: 0, sun: .8, wet: 0, wind, direction: 90 };
    const a = need(forecast({ renderTick: 10, tickSeconds: 5, cloudSecPerTick, weather, daylight: { light: 1 } })?.sky);
    const x0 = a.drift[0]!, e0 = a.evolve, tile = a.tile;
    const b = need(forecast({ renderTick: 11, tickSeconds: 5, cloudSecPerTick, weather, daylight: { light: 1 } })?.sky);
    const dx = b.drift[0]! - x0 - Math.round((b.drift[0]! - x0) / tile) * tile;
    return { mps: (dx * (surface.unit ?? 1.75)) / 5, evolvePerSec: (b.evolve - e0) / 5 };
  };
  // Same wind produces the same physical drift in m/s regardless of city span (Berlin vs Tokyo vs Paris).
  const wBerlin = 3.84 / 14;
  const b1 = measureDriftMps(berlin, wBerlin, 5);
  const t1 = measureDriftMps(tokyo, wBerlin, 5);
  const p1 = measureDriftMps(paris, wBerlin, 5);
  assert.ok(Math.abs(b1.mps - t1.mps) < 1e-6 && Math.abs(b1.mps - p1.mps) < 1e-6, "drift m/s does not vary with map span");
  assert.ok(b1.mps >= 4.0 && b1.mps <= 6.0, `Berlin typical wind drift should be 4-6 m/s, got ${b1.mps.toFixed(2)}`);
  const morphPeriodSec = 1 / b1.evolvePerSec;
  assert.ok(morphPeriodSec >= 600 && morphPeriodSec <= 1200, `cumulus morph period should be 10-20 min, got ${morphPeriodSec.toFixed(1)} s`);

  // At 5-minute playback speed (300x, 60 ticks/real s, ~0.099 cloud-s/tick), real-second drift and morph stay calm.
  const cloudSecAt300x = (5 / 300) * Math.min(6, 1 + Math.log2(300) * 0.6);
  const b300 = measureDriftMps(berlin, wBerlin, cloudSecAt300x);
  const mPerRealSec300x = b300.mps * 300;
  assert.ok(mPerRealSec300x < 35, `300x real-second drift must stay calm, got ${mPerRealSec300x.toFixed(1)} m/real s`);
  const morphRealSec300x = 1 / (b300.evolvePerSec * 300);
  assert.ok(morphRealSec300x > 100, `300x base morph period must exceed 100 real s, got ${morphRealSec300x.toFixed(1)} s`);

  // Switching speed mid-playback does not jump, and seeking to a sim time draws the exact same frame as a fresh sky.
  const forecast = createCityWeather(berlin);
  const weather: WeatherState = { cloud: .5, rain: 0, sun: .8, wet: 0, wind: wBerlin, direction: 90 };
  const f10 = need(forecast({ renderTick: 10, tickSeconds: 5, cloudSecPerTick: 5, weather, daylight: { light: 1 } })?.sky);
  const x10 = f10.drift[0]!, e10 = f10.evolve;
  const f11 = need(forecast({ renderTick: 11, tickSeconds: 5, cloudSecPerTick: cloudSecAt300x, weather, daylight: { light: 1 } })?.sky);
  const jumpDx = Math.abs(f11.drift[0]! - x10);
  assert.ok(jumpDx < 1, `speed switch must not teleport clouds, moved ${jumpDx.toFixed(3)} units`);
  assert.ok(f11.evolve - e10 > 0 && f11.evolve - e10 < 1e-3, "evolve advances gently across speed switch");
  const sought = need(forecast({ renderTick: 250, tickSeconds: 5, cloudSecPerTick: cloudSecAt300x, weather, daylight: { light: 1 } })?.sky);
  const fresh = need(createCityWeather(berlin)({ renderTick: 250, tickSeconds: 5, cloudSecPerTick: 5, weather, daylight: { light: 1 } })?.sky);
  assert.deepEqual([...sought.drift, sought.evolve], [...fresh.drift, fresh.evolve], "seek reproduces exact sim-time frame");

  // Dropped render frames at 300x (large forward step within the same skyEpoch) stay compressed and never snap to raw sim time.
  const playback = createCityWeather(berlin);
  const s0 = need(playback({ renderTick: 16, tickSeconds: 5, cloudSecPerTick: cloudSecAt300x, skyEpoch: 1, weather, daylight: { light: 1 } })?.sky);
  const sx0 = s0.drift[0]!, se0 = s0.evolve;
  const s1 = need(playback({ renderTick: 48, tickSeconds: 5, cloudSecPerTick: cloudSecAt300x, skyEpoch: 1, weather, daylight: { light: 1 } })?.sky);
  const droppedMoveM = (s1.drift[0]! - sx0 - Math.round((s1.drift[0]! - sx0) / s0.tile) * s0.tile) * unit;
  assert.ok(droppedMoveM > 5 && droppedMoveM < 25, `32 dropped ticks at 300x should drift ~15 m, got ${droppedMoveM.toFixed(1)} m`);
  assert.ok(s1.evolve - se0 > 0 && s1.evolve - se0 < 0.01, "dropped ticks at 300x keep calm morphing");
  // Incrementing skyEpoch (explicit seek) snaps deterministically to sim time.
  const sSeek = need(playback({ renderTick: 250, tickSeconds: 5, cloudSecPerTick: cloudSecAt300x, skyEpoch: 2, weather, daylight: { light: 1 } })?.sky);
  assert.deepEqual([...sSeek.drift, sSeek.evolve], [...fresh.drift, fresh.evolve], "epoch change snaps to exact sim-time frame");
});

test("a close look at one house of a small town is clear of cloud, while the whole town keeps its sky", () => {
  const sky = need(createCityWeather(scene)(frame({ cloud: .6 }))?.sky);
  const [left = 0, right = 0] = scene.bounds, across = right - left;
  assert.equal(skyFade(sky, across / 3), 0, "the camera is under the clouds, not in a fog of them");
  assert.ok(skyFade(sky, across * 1.6) > .9, "the town from afar keeps its clouds");
});

test("a design edit that leaves the weather alone leaves the clouds where they were", () => {
  // A design edit draws the world again: a new view, a new weather for the same world, and the session reopened at the
  // tick it had reached, a little behind the frame on screen. The clouds go on as if nothing happened.
  const reading = (t: number): WeatherState => ({ cloud: .6, rain: 0, sun: .7, wet: 0, wind: .3 + .2 * Math.sin(t / 3), direction: 70 + t });
  const at = (t: number): WeatherFrame => ({ renderTick: t, tickSeconds: 5, cloudSecPerTick: .9, skyEpoch: 1, weather: reading(t), daylight: { light: 1 } });
  const ticks = [...Array.from({ length: 24 }, (_, i) => 20 + i * .25), 25, ...Array.from({ length: 20 }, (_, i) => 25.25 + i * .25)];
  const edit = 24;
  const state = (sky: SkyFrame): number[] => [...sky.drift, sky.evolve, ...sky.lit, ...sky.map.air];
  const steady = createCityWeather({ ...city, seed: "steady" });
  const expected = ticks.map((t) => state(need(steady(at(t))?.sky)));
  for (const roofs of [30, 70]) {
    const before = createCityWeather({ ...city, keep: "town/" + roofs });
    const drawn = ticks.slice(0, edit).map((t) => state(need(before(at(t))?.sky)));
    const after = createCityWeather({ ...city, height: roofs, keep: "town/" + roofs });
    drawn.push(...ticks.slice(edit).map((t) => state(need(after(at(t))?.sky))));
    if (roofs === city.height) assert.deepEqual(drawn, expected, "the same sky, frame for frame");
    // Over taller roofs the sky is laid again, but the wind has carried its clouds just as far.
    else for (let i = 0; i < ticks.length; i++) assert.deepEqual(drawn[i]?.slice(0, 3), expected[i]?.slice(0, 3), "drift at tick " + ticks[i]);
  }
  // Played straight through, the clouds never jump or step back: the frame behind the last holds them still.
  const moves = expected.slice(1).map((s, i) => Math.hypot((s[0] ?? 0) - (expected[i]?.[0] ?? 0), (s[1] ?? 0) - (expected[i]?.[1] ?? 0)));
  assert.equal(moves[edit - 1], 0, "the session reopened a little behind holds the clouds");
  assert.ok(Math.max(...moves) <= 1.6 * (moves[0] ?? 0), "no frame moves the clouds further than a frame of wind: " + Math.max(...moves));
});
