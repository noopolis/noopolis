import assert from "node:assert/strict";
import { test } from "vitest";
import { weatherAt, type WeatherReading } from "@noopolis/model";
import { createCityWeather, type CityWeatherSurface, type WeatherFrame } from "./city-weather.ts";
import type { WeatherStream } from "./city-weather-geometry.ts";

// Amsterdam's old centre: 1,700 units across at 2.4 m a unit, about 4 km by 3.4 km.
const unit = 2.4;
const city: CityWeatherSurface & { seed: string } = { bounds: [-850, 850, -700, 700], ground: 0, height: 30, seed: "amsterdam", unit };
const km = (v: number): number => v * unit / 1000;
const base: WeatherReading = { cloud: .5, rain: 0, wet: 0, sun: .4, wind: .2, direction: 90, cover: .35, deck: .2 };
// A band 1 km deep moving east, its leading edge on the centre line.
const front: WeatherReading = { ...base, rain: .6, front: { heading: 90, edge: 0, width: 1, rate: 4 } };
// One shower north-east of the centre.
const shower: WeatherReading = { ...base, rain: 0, cells: [{ x: 1.1, z: -.6, radius: .45, rate: 6 }] };
const frame = (weather: WeatherReading, renderTick = 20): WeatherFrame => ({ renderTick, weather, daylight: { light: .9 } });
const need = <T>(value: T | null | undefined): T => {
  assert.ok(value);
  return value;
};
// Where each streak meets the ground (its lower vertex), in km from the centre.
function feet(stream: WeatherStream | undefined): [number, number][] {
  const out: [number, number][] = [], d = need(stream).data;
  for (let i = 1; i < need(stream).count; i += 2) out.push([km(d[i * 7] ?? 0), km(d[i * 7 + 2] ?? 0)]);
  return out;
}
// The most rain weatherAt gives within `reach` km of a point: the map is about 120 m a texel.
const rainNear = (r: WeatherReading, x: number, z: number, reach = .15): number => {
  let most = 0;
  for (const dx of [-reach, 0, reach]) for (const dz of [-reach, 0, reach]) most = Math.max(most, weatherAt(r, x + dx, z + dz).rain);
  return most;
};

test("rain falls only inside a front's band, sweeping with it, and under shower cells", () => {
  const forecast = createCityWeather(city);
  const band = feet(need(forecast(frame(front))).rain);
  assert.ok(band.length > 60, "the band rains: " + band.length);
  for (const [x, z] of band) assert.ok(rainNear(front, x, z) > .01, `a streak at ${x.toFixed(2)}, ${z.toFixed(2)} km outside the band`);
  assert.ok(band.every(([x]) => x < .2 && x > -1.2), "nothing ahead of the leading edge or far behind the band");
  // A tick later the band has moved a kilometre east: so has the rain.
  const moved: WeatherReading = { ...front, front: { heading: 90, edge: 1, width: 1, rate: 4 } };
  const later = feet(need(forecast(frame(moved, 21))).rain);
  assert.ok(later.every(([x]) => x > -.2 && x < 1.2) && later.length > 60);
  const cell = feet(need(createCityWeather(city)(frame(shower))).rain);
  assert.ok(cell.length > 5, "the shower rains: " + cell.length);
  for (const [x, z] of cell) assert.ok(Math.hypot(x - 1.1, z + .6) < .45 + .15, "rain only under the cell");
  // An old forecast without a front or cells still rains everywhere.
  const everywhere = feet(need(createCityWeather(city)(frame({ ...base, rain: .6 }))).rain);
  assert.ok(everywhere.some(([x]) => x < -1.2) && everywhere.some(([x]) => x > 1.2));
});

test("puddles and wet darkening lie where the band has passed, not ahead of it", () => {
  const forecast = createCityWeather({ ...city, inside: () => true }), streams = need(forecast(frame({ ...front, wet: 0 })));
  const sky = need(streams.sky), size = sky.map.size, [x0 = 0, , width = 1] = sky.domain;
  // Wet bytes by column across the map, from west to east, along the middle row.
  const row = Array.from({ length: size }, (_, i) => [km(x0 + (i + .5) * width / size), (sky.map.wet[((size >> 1) * size + i) * 2] ?? 0) / 255]);
  assert.ok(row.filter(([x]) => (x ?? 0) > .3).every(([, w]) => w === 0), "ahead of the band the ground is dry");
  assert.ok(row.some(([x, w]) => (x ?? 0) < -.3 && (w ?? 0) > .6), "under the band it is soaked");
  assert.ok(sky.wet > 0);
  const camera = { right: [1, 0, 0], down: [0, -.6, .8], front: [0, .8, .6], scale: 3, ox: 1100, oy: 600, w: 2200, h: 1200 };
  const puddles = need(need(forecast(frame({ ...front, wet: 0 }, 20.01), camera)).ground);
  assert.ok(puddles.count > 100, "puddles under the band");
  for (let i = 0; i < puddles.count; i++) assert.ok(km(puddles.data[i * 7] ?? 0) < .25, "a puddle ahead of the band");
});

test("the map lays a front's stratiform shield ahead of the band and towers over shower cells", () => {
  const sky = need(need(createCityWeather(city)(frame({ ...front, cells: shower.cells }))).sky);
  const size = sky.map.size, [x0 = 0, z0 = 0, w = 1, d = 1] = sky.domain;
  const at = (x: number, z: number, c: number): number => {
    const i = Math.floor((x * 1000 / unit - x0) / w * size), j = Math.floor((z * 1000 / unit - z0) / d * size);
    return (sky.map.air[(j * size + i) * 4 + c] ?? 0) / 255;
  };
  assert.ok(at(-.5, 0, 0) > .95 && at(-.5, 0, 2) > .9, "the band is a full deck");
  assert.ok(at(.5, .5, 0) > .6 && at(.5, .5, 0) < .99 && at(.5, .5, 2) > .3, "the shield thickens ahead of it");
  assert.ok(at(1.1, -.6, 3) > .9 && at(1.1, -.6, 1) > .5, "a dark tower rains over the shower");
  assert.ok(at(1.9, 1.3, 3) === 0 && at(1.9, 1.3, 1) === 0, "fair weather away from both");
});

test("frames reuse every buffer: the map, the sky and the streams are rewritten in place", () => {
  const forecast = createCityWeather(city);
  const first = need(forecast(frame(front, 10))), sky = need(first.sky), rain = need(first.rain);
  const held = [first, sky, sky.map, sky.map.air, sky.map.wet, sky.drift, sky.haze, rain.data];
  for (let t = 10.02; t < 16; t += .02) {
    // The band sweeps east between ticks, as the live session blends it.
    const edge = (t - 10) * .3, streams = need(forecast(frame({ ...front, front: { heading: 90, edge, width: 1, rate: 4 } }, t)));
    const now = [streams, streams.sky, streams.sky?.map, streams.sky?.map.air, streams.sky?.map.wet, streams.sky?.drift, streams.sky?.haze,
      streams.rain?.data ?? rain.data];
    now.forEach((value, i) => assert.equal(value, held[i]));
  }
});
