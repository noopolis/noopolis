import assert from "node:assert/strict";
import { test } from "vitest";
import { createCityWeather, type CityWeatherSurface, type SkyFrame, type WeatherFrame, type WeatherStreams } from "./city-weather.ts";
import { rainImpact } from "./city-weather-rain.ts";
import { puffFloats, skyFade } from "./city-weather-sky.ts";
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

// x, y, z, radius, alpha, tone, cut, aspect, seed.
type Puff = [number, number, number, number, number, number, number, number, number];
function puffs(sky: SkyFrame): Puff[] {
  return Array.from({ length: sky.count }, (_, i): Puff => {
    const k = i * puffFloats, d = sky.puffs;
    return [d[k] ?? 0, d[k + 1] ?? 0, d[k + 2] ?? 0, d[k + 3] ?? 0, d[k + 4] ?? 0, d[k + 5] ?? 0, d[k + 6] ?? 0, d[k + 7] ?? 0, d[k + 8] ?? 0];
  });
}
// Amsterdam's old centre: 1,700 units across at 2.4 m a unit.
const city: CityWeatherSurface & { seed: string } = { bounds: [-850, 850, -700, 700], ground: 0, height: 30, seed: "amsterdam", unit: 2.4 };

test("cumulus sit hundreds of metres up over a city, many of them, with dark flat bases under sunlit crowns", () => {
  const sky = need(createCityWeather(city)(frame({ cloud: .72 }, 40))?.sky), p = puffs(sky).filter((v) => v[7] > .5);
  assert.ok(p.length > 120, "a city-wide sky holds many clouds, not a few blobs");
  const base = Math.min(...p.map((v) => v[1])) * 2.4, top = Math.max(...p.map((v) => v[1] + v[3])) * 2.4;
  assert.ok(base > 450 && base < 900 && top < 1600, "cloud bases sit at a fair-weather cumulus height");
  assert.ok(Math.max(...p.map((v) => v[3])) * 2.4 < 450, "each puff is a few hundred metres at most");
  const flat = p.filter((v) => v[6] > -1.5), crowns = p.filter((v) => v[5] > .8);
  assert.ok(flat.length && crowns.length && flat.every((v) => v[5] < .3), "the flat-cut puffs are the shaded base");
  assert.ok((sky.top[1] ?? 0) > (sky.base[1] ?? 0) + .2, "crowns are lighter than bases");
  assert.ok(p.every((v) => v[4] > 0 && v[4] <= 1 && v.every(Number.isFinite)));
  // A small grid world keeps its clouds in frame: just above the roofs, inside its span.
  const small = puffs(need(createCityWeather({ ...scene, height: 4.2 })(frame({ cloud: .72 }, 40))?.sky));
  assert.ok(small.length && small.every((v) => v[1] > 4.2 && v[1] < 4.2 + 14));
  // Fair weather keeps a few small clouds; rain brings a low, grey deck and darker cloud.
  const fair = need(createCityWeather(city)(frame({ cloud: .08 }, 40))?.sky);
  const rain = need(createCityWeather(city)(frame({ cloud: .98, rain: 1, sun: .1 }, 40))?.sky);
  assert.ok(fair.count < sky.count / 2 && rain.count > sky.count / 2);
  const deck = (frame: SkyFrame): number => puffs(frame).filter((v) => v[7] < .5).reduce((sum, v) => sum + v[4], 0);
  assert.ok(deck(rain) > 3 * deck(sky) && deck(fair) === 0, "heavy cover lays a flat grey deck");
  assert.ok((rain.top[0] ?? 0) < (sky.top[0] ?? 0) && rain.haze[3]! > sky.haze[3]! && rain.hazeDensity > sky.hazeDensity);
});

test("clouds fade in and out and follow a step in the weather without popping, and thin out as the camera drops under them", () => {
  const forecast = createCityWeather(city);
  let previous: Uint8Array | null = null, worst = 0;
  // About a frame apart at a fast playback speed.
  for (let t = 40; t < 70; t += .02) {
    // The simulation steps once a tick: cover jumps from fair to cloudy at tick 50.
    const sky = need(forecast(frame({ cloud: t < 50 ? .08 : .72, wind: .4 }, t))?.sky);
    if (previous) for (let i = 0; i < sky.shadow.length; i++) worst = Math.max(worst, Math.abs((sky.shadow[i] ?? 0) - (previous[i] ?? 0)));
    previous = sky.shadow.slice();
  }
  assert.ok(worst < 30, "no frame darkens or clears a patch of ground at once: " + worst);
  const sky = need(forecast(frame({ cloud: .72 }, 90))?.sky);
  assert.equal(skyFade(sky, sky.fadeNear * .9), 0, "close in, the camera is under the clouds");
  assert.equal(skyFade(sky, sky.fadeFar * 1.1), 1);
  for (let a = sky.fadeNear; a < sky.fadeFar; a += 5) assert.ok(skyFade(sky, a + 5) - skyFade(sky, a) < .05, "zooming fades them smoothly");
  assert.ok(sky.fadeNear * 2.4 > 400, "a street-level view of the city is clear of cloud");
});

test("weather moves in world space, reuses scratch on orbit and returns exactly to a previous observation", () => {
  const forecasts = createCityWeather(scene), storm = frame({ cloud: .91, rain: 1, wind: .83, wet: .77 });
  const held = need(forecasts(storm));
  const saved: Record<string, Float32Array> = { ...snapshot(held), sky: need(held.sky).puffs.slice(0, need(held.sky).count * puffFloats) };
  const revisions = [held.sky, held.rain, held.ground].map(s => s?.revision);
  const orbited = forecasts(structuredClone(storm), { yaw: 2.2, zoom: 14, w: 390, h: 780 });
  assert.equal(orbited, held);
  assert.deepEqual([orbited?.sky, orbited?.rain, orbited?.ground].map(s => s?.revision), revisions);
  const moving = need(forecasts({ ...storm, renderTick: storm.renderTick+.2 }));
  assert.equal(moving, held, "one result, its streams rewritten in place");
  assert.notDeepEqual(snapshot(moving).rain, saved.rain);
  assert.notDeepEqual(need(moving.sky).puffs.slice(0, saved["sky"]?.length), saved["sky"]);
  assert.deepEqual(snapshot(forecasts(frame({}, 77))), {});
  const back = need(forecasts(storm));
  assert.deepEqual({ ...snapshot(back), sky: need(back.sky).puffs.slice(0, need(back.sky).count * puffFloats) }, saved);
  const fresh = need(createCityWeather(scene)(storm));
  assert.deepEqual({ ...snapshot(fresh), sky: need(fresh.sky).puffs.slice(0, need(fresh.sky).count * puffFloats) }, saved);
  assert.notDeepEqual(snapshot(createCityWeather({ ...scene,seed: "inlet" })(storm)).rain, saved.rain);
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
