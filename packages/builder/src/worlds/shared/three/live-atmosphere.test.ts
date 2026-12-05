import assert from "node:assert/strict";
import { test } from "vitest";
import type { WeatherReading } from "@noopolis/model";
import { frameTransition } from "../../../simulation/live/index.ts";
import { cityLighting } from "../layout/city-lighting.ts";
import { cityMesh } from "./city-mesh.ts";
import { streetWeatherSurface, buildingWeatherSurface } from "./city-weather-surface.ts";

const sky = { cloud: .2, rain: 0, sun: .8, wind: .2, direction: 358, wet: .6 };
const need = <T>(value: T | null | undefined): T => {
  assert.ok(value);
  return value;
};
const tick = (n: number, minute: number, light: number, weather: WeatherReading) => ({ tick: n, loop: 0, simTime: n * 300, agents: [],
  daylight: { minute, light, phase: light ? "day" : "night" }, weather });

test("the local clock and wind cross midnight and north without jumping", () => {
  const a = tick(1, 1438, 0, sky);
  const b = tick(2, 3, 0, { ...sky, rain: .8, direction: 2 });
  const at = need(frameTransition(a, b));
  assert.deepEqual(at(.5).daylight, { minute: .5, light: 0, phase: "night" });
  assert.equal(at(.5).weather?.direction, 0);
  assert.equal(at(.5).weather?.rain, .4);
  assert.deepEqual(at(0).weather, sky);
  assert.equal(at(1), b);
  assert.equal(frameTransition(a, { ...b, loop: 1 }), null);
  const rewind = need(frameTransition(tick(4, 65, 0, sky), tick(5, 60, 0, sky)));
  assert.equal(rewind(.5).daylight?.minute, 62.5, "a custom clock can turn back without advancing through a whole day");
});

test("a front sweeps and showers drift between ticks, but a wrapped or respawned cell and a new front step", () => {
  const front = { heading: 60, edge: 4, width: 80, rate: 2 }, cell = { x: 1, z: 1, radius: 2, rate: 5 };
  const a = tick(1, 600, 1, { ...sky, front, cells: [cell, { ...cell, x: 19.5 }] });
  const b = tick(2, 605, 1, { ...sky, front: { ...front, edge: 6 }, cells: [{ ...cell, x: 3 }, { ...cell, x: -19.5 }] });
  const half = need(frameTransition(a, b))(.5).weather;
  assert.equal(half?.front?.edge, 5);
  assert.deepEqual(half?.cells?.map(c => c.x), [2, -19.5]);
  const fresh = need(frameTransition(a, tick(2, 605, 1, { ...sky, front: { ...front, edge: -70 } })))(.5).weather;
  assert.equal(fresh?.front?.edge, -70);
});

test("cloud cover cools the daylight without switching on lamps in the afternoon", () => {
  const sun = { ...sky, sun: 1, cloud: 0 }, rain = { ...sky, sun: 0, cloud: 1 };
  const day = { light: 1 }, night = { light: 0 };
  assert.deepEqual(cityLighting(night,sun), cityLighting(night,rain));
  assert.equal(cityLighting(day,rain).glow, 0);
  assert.ok(cityLighting(day,rain).gain[0] < cityLighting(day,sun).gain[0]);
  assert.equal(cityLighting(night,sun).glow, 1);
});

test("rain hits the actual roof slope, raised sidewalk and ground mesh", () => {
  const mesh = cityMesh();
  mesh.ground(0,0,16,10,0,"#888888");
  mesh.box(0,0,4,16,.28,1,"#bbbbbb");
  mesh.tag("home");
  mesh.roof(0,3,0,6,2,4,"#553333","#777777");
  const city = { mesh, bounds: [-12,12,-6,6], buildings: new Map([["home", { shell: { base: 0 } }]]) };
  const { inside, height, roofAt, groundAt } = streetWeatherSurface(city);
  assert.equal(height, 5);
  assert.equal(roofAt(0,0), 5);
  assert.ok(roofAt(0,1) > 3 && roofAt(0,1) < 5);
  assert.equal(groundAt(0,0), 0);
  assert.equal(roofAt(0,4), .28);
  assert.equal(groundAt(0,4), .28);
  assert.equal(inside(0,4), true);
  assert.equal(inside(10,0), false, "no rain pools past the edge of the diorama");
});

test("cutaway rooms shelter their full footprint on every floor and across summit decks", () => {
  const level = (x: number, y: number) => ({ walls: {
    perimeter: [[x-4,y,-3],[x+4,y,-3],[x+4,y,3],[x-4,y,3]],
    contours: [{ corners: [[x-4,y,3],[x-4,y+2.45,3]] }],
  } });
  const building = { story: 3, floors: [[],[]] };
  const mesh = cityMesh();
  mesh.ground(0,0,12,10,.12,"#888888");
  const site = { bounds: [-6,20,-5,5], mesh };
  const groundFloor = { ...site, ...level(0,.57), floor: 0 };
  const roof = buildingWeatherSurface(building,groundFloor);
  assert.ok(roof.roofAt(3.99,2.99) > 6);
  assert.equal(roof.roofAt(0,4), .12);
  const decks = buildingWeatherSurface({ ...building, summit: true }, { ...site, ...level(0,.57), floor: 0, levels: [level(0,.57),level(14,3.57)] });
  assert.ok(decks.roofAt(13,2) > decks.roofAt(1,2));
  assert.equal(decks.roofAt(9,0), decks.groundAt(9,0));
});
