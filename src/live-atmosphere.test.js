import assert from "node:assert/strict";
import test from "node:test";
import { frameTransition } from "./live-motion.js";
import { weatherPlan } from "./live-weather.js";
import { streetWeatherGround } from "./street-weather-ground.js";

const sky = { cloud: .2, rain: 0, sun: .8, wind: .2, direction: 358, wet: .6 };
const tick = (n, minute, light, weather) => ({ tick: n, loop: 0, simTime: n * 300, agents: [],
  daylight: { minute, light, phase: light ? "day" : "night" }, weather });

test("the local clock and wind cross midnight and north without jumping", () => {
  const a = tick(1, 1438, 0, sky);
  const b = tick(2, 3, 0, { ...sky, rain: .8, direction: 2 });
  const at = frameTransition(a, b);
  assert.deepEqual(at(.5).daylight, { minute: .5, light: 0, phase: "night" });
  assert.equal(at(.5).weather.direction, 0);
  assert.equal(at(.5).weather.rain, .4);
  assert.deepEqual(at(0).weather, sky);
  assert.equal(at(1), b);
  assert.equal(frameTransition(a, { ...b, loop: 1 }), null);
  const rewind = frameTransition(tick(4, 65, 0, sky), tick(5, 60, 0, sky));
  assert.equal(rewind(.5).daylight.minute, 62.5, "a custom clock can turn back without advancing through a whole day");
});

test("clear skies at midnight have no sun glow and rain continues in the dark", () => {
  const weather = { ...sky, rain: .7, sun: 1, wind: .8 };
  const view = { w: 360, h: 220, project: ([x,,z]) => ({ x: 4 * x, y: 4 * z }) };
  const night = weatherPlan(weather, { ...view, daylight: { minute: 0, light: 0 } }, 4);
  const day = weatherPlan(weather, { ...view, daylight: { minute: 720, light: 1 } }, 4);
  assert.equal(night.light, 0);
  assert.ok(day.light > .8);
  assert.deepEqual(night.streaks, day.streaks);
  assert.ok(night.streaks.length && night.puddles.length && night.leaves.length);
});

test("puddles stay behind the city's roofs when its camera rotates", () => {
  const house = { id: "home", x: 0, z: 0, shell: { width: 2, depth: 2, base: 0, height: 4 } };
  const visible = streetWeatherGround({ buildings: new Map([["home", house]]), mesh: { owners: new Map() } }, 0);
  const east = visible({ front: [.6, .8, 0] });
  assert.equal(east(0, 0), false);
  assert.equal(east(-3, 0), false);
  assert.equal(east(3, 0), true);
  const west = visible({ front: [-.6, .8, 0] });
  assert.equal(west(-3, 0), true);
  assert.equal(west(3, 0), false);
  assert.equal(west(0, 2), true);
});
