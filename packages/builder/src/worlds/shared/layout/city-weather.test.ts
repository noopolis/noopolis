// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { createCityWeather } from "./city-weather.ts";
import { rainImpact } from "./city-weather-rain.ts";

const scene = { bounds: [-16, 16, -14, 14], ground: .2, height: 4.2, seed: "test-quay" };
const fair = { cloud: .08, rain: 0, sun: .9, wet: 0, wind: .12, direction: 80 };
const frame = (values, renderTick = 3.45, light = .9) =>
  ({ renderTick, weather: { ...fair, ...values }, daylight: { light } });
const snapshot = streams => Object.fromEntries(Object.entries(streams || {}).filter(([, s]) => s)
  .map(([k, s]) => [k, s.data.slice(0, s.count * 7)]));
function points(stream) {
  return Array.from({ length: stream.count }, (_, i) => [...stream.data.slice(7*i, 7*i+7)]);
}

test("a cumulus bank is one closed mesh with a flat base, lobed silver crown and thinning edges", () => {
  const forecast = createCityWeather({ ...scene, height: 72 });
  const one = frame({ cloud: .35 }), cloud = forecast(one).clouds, p = points(cloud);
  assert.ok(cloud.closed && cloud.count % 3 === 0);
  const low = Math.min(...p.map(v => v[1])), high = Math.max(...p.map(v => v[1]));
  assert.ok(low > 72, "a regional tower stays below the same cloud deck");
  const x = p.map(v => v[0]), z = p.map(v => v[2]);
  assert.ok(Math.max(Math.max(...x)-Math.min(...x), Math.max(...z)-Math.min(...z)) > (high-low)*3);
  const neighbors = new Map(), edges = new Map(), byKey = new Map();
  const add = (a, b) => {
    if (!neighbors.has(a)) neighbors.set(a, new Set());
    neighbors.get(a).add(b);
    const key = a < b ? a + "/" + b : b + "/" + a;
    edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1));
  };
  for (let i = 0; i < p.length; i += 3) {
    const ids = p.slice(i, i+3).map(v => {
      const key = v.slice(0, 3).join(",");
      byKey.set(key, v);
      return key;
    });
    add(ids[0],ids[1]); add(ids[1],ids[2]); add(ids[2],ids[0]);
  }
  assert.ok([...edges.values()].every(balance => balance === 0), "every surface edge has an oppositely wound neighbor");
  const seen = new Set(), pending = [byKey.keys().next().value];
  while (pending.length) {
    const k = pending.pop();
    if (seen.has(k)) continue;
    seen.add(k);
    for (const n of neighbors.get(k)) pending.push(n);
  }
  assert.equal(seen.size, byKey.size, "all lobes belong to the same volume");
  const crowns = [...byKey].filter(([k,v]) => v[1] > low+.35*(high-low) &&
    [...neighbors.get(k)].every(n => byKey.get(n)[1] <= v[1]));
  assert.ok(crowns.length >= 2);
  const base = p.filter(v => v[1] === low);
  assert.ok(base.length > cloud.count * .06);
  const green = arr => arr.reduce((sum,v) => sum + v[4], 0) / arr.length;
  assert.ok(green(p.filter(v => v[1] > high-.15*(high-low))) > green(base) + .12);
  assert.ok(Math.max(...p.map(v => v[6])) - Math.min(...p.map(v => v[6])) > .22);
  assert.ok(p.every(v => v.slice(3).every(n => n >= 0 && n <= 1)));
  const full = points(forecast(frame({ cloud: 1,rain: .9 }, 3.45, 0)).clouds);
  assert.ok(full.length > p.length && full.length < 8000);
  assert.ok(full.some(v => v[3] > .43 && v[4] > .52 && v[5] > .64), "rainy night crowns still pick up a silver-blue sky");
});

test("weather moves in world space, reuses scratch on orbit and returns exactly to a previous observation", () => {
  const forecasts = createCityWeather(scene), storm = frame({ cloud: .91, rain: 1, wind: .83, wet: .77 });
  const held = forecasts(storm), saved = snapshot(held), revisions = Object.values(held).map(s => s.revision);
  const orbited = forecasts(structuredClone(storm), { yaw: 2.2, zoom: 14, w: 390, h: 780 });
  assert.equal(orbited, held);
  assert.deepEqual(Object.values(orbited).map(s => s.revision), revisions);
  const moving = forecasts({ ...storm, renderTick: storm.renderTick+.2 });
  assert.equal(moving.clouds.data, held.clouds.data);
  assert.notDeepEqual(snapshot(moving).rain, saved.rain);
  assert.notDeepEqual(snapshot(moving).clouds, saved.clouds);
  assert.deepEqual(snapshot(forecasts(frame({}, 77))), {});
  assert.deepEqual(snapshot(forecasts(storm)), saved);
  assert.deepEqual(snapshot(createCityWeather(scene)(storm)), saved);
  assert.notDeepEqual(snapshot(createCityWeather({ ...scene,seed: "inlet" })(storm)).rain, saved.rain);
});

test("slanting rain meets the first upstream roof or wall even when its nominal ground hit is in the open", () => {
  const roof = (x, z) => x > 1.2 && x < 2.3 && Math.abs(z) < 2 ? 5 : .2;
  assert.equal(roof(4,0), .2);
  const intercepted = rainImpact(4,0,.2,11,.5,0,roof);
  assert.ok(intercepted >= 5 && intercepted < 5.03);
  assert.ok(rainImpact(4,0,.2,11,-.5,0,roof) < .23);
  const side = rainImpact(3,0,0,12,.5,0,(x,z) => x > -1 && x < .5 && Math.abs(z)<1 ? 10 : 0);
  assert.ok(Math.abs(side-8) < .015);
  const model = createCityWeather({ ...scene,height: 5,roofAt: roof });
  for (let i = 0; i < 7; i++) {
    const p = points(model(frame({rain: 1, wind: 1, direction: 90},i*.15)).rain);
    for (let j = 0; j < p.length; j += 2) {
      const tail = p[j], head = p[j+1];
      assert.ok(tail[1] > head[1] && tail[0] < head[0]);
      assert.ok(Math.abs(tail[2]-head[2]) < 1e-5);
      for (const f of [0,.25,.5,.75,1]) {
        const at = tail.slice(0,3).map((v,k) => v + (head[k]-v)*f);
        assert.ok(at[1] >= roof(at[0],at[2]));
      }
    }
  }
});

test("wet patches follow the actual terrain, dry up and leave a clear sky with only windborne leaves", () => {
  let reads = 0;
  const groundAt = (x,z) => { reads++; return .02*x + .009*z; };
  const roofAt = (x,z) => Math.abs(x)<3 && Math.abs(z)<3 ? 4.2 : groundAt(x,z);
  const picture = createCityWeather({ ...scene,groundAt,roofAt });
  assert.equal(picture(frame({})), null);
  assert.equal(reads,0);
  const wet = points(picture(frame({wet: .9})).ground), dry = points(picture(frame({wet: .25})).ground);
  assert.ok(wet.length > dry.length);
  for (const [x,y,z] of wet) {
    assert.ok(Math.abs(y-groundAt(x,z)-.029) < 1e-5);
    assert.ok(y > roofAt(x,z));
  }
  assert.equal(picture(frame({wet: 0})), null);
  const gust = picture(frame({wind: .9}));
  assert.equal(gust.clouds, undefined); assert.equal(gust.rain,undefined);
  const leaves = snapshot(gust).ground;
  assert.ok(leaves.length && [...leaves].every(Number.isFinite));
  assert.notDeepEqual(snapshot(picture(frame({wind: .9},4))).ground, leaves);
});
