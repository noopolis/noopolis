import assert from "node:assert/strict";
import { test, afterAll } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse, stringify } from "yaml";
import { canalMetropolis, canalWard } from "../catalog/index.ts";
import { daylightState, forecastState, type SimWorld, type Society } from "@noopolis/model";
import { openingDaylight, sampleDaylight } from "@noopolis/model";
import { engineModule, sessionInput, type SessionInput } from "../live/index.ts";
import { emptySociety } from "@noopolis/model";
import { configureDaylight, configureWeather, installWorldPackage } from "./index.ts";
import { projectFiles } from "../export/index.ts";
import { sampleWeather, type WeatherReading } from "@noopolis/model";
import { must, type Engine } from "./world-test-support.ts";

const dir = await mkdtemp(join(tmpdir(), "noopolis-day-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const module = join(dir, "engine.mjs");
await writeFile(module, engineModule());
const { createSession }: Engine = await import(pathToFileURL(module).href);
const inputFor = (project: Society) => sessionInput(projectFiles(project));
const observations = (input: SessionInput, count = input.settings.ticks) => {
  const session = createSession(input);
  return Array.from({ length: count }, () => session.step().sample);
};
const daylight = (variables: Record<string, number>) => must(sampleDaylight(variables), "daylight");
// One weather level of a sample: rain, wet, cloud, wind or sun.
const level = (sky: WeatherReading | undefined, key: "cloud" | "rain" | "wet" | "sun" | "wind") => must(sky, "weather")[key];

test("a generated city's first complete day uses the native clock, all lighting phases and evolving weather", () => {
  const town: Society = canalMetropolis(1), input = inputFor(town), samples = observations(input);
  assert.equal(samples.length, 288);
  assert.deepEqual(input.settings.capabilities, ["weather", "daylight"]);
  assert.deepEqual([...new Set(samples.map(s => daylight(s.variables).phase))], ["day", "dusk", "night", "dawn"]);
  assert.deepEqual(new Set(samples.map(s => s.variables.weather_front)), new Set([0, 1, 2, 3]));
  for (const [index, sample] of samples.entries()) {
    const day = daylight(sample.variables);
    assert.equal(sample.sim_time, 300 * index);
    assert.equal(day.minute, (440 + index * 5) % 1440);
    assert.equal(day.minute, sample.variables.local_minute);
    if (day.phase === "night") assert.equal(sample.variables.weather_sun, 0);
  }
  const skies = samples.map(s => sampleWeather(s.variables));
  assert.ok(skies.some(s => level(s, "rain") > .95 && level(s, "wet") > .95 && level(s, "cloud") > .95));
  assert.ok(skies.some(s => level(s, "rain") < .05 && level(s, "wet") > .5), "pavement stays wet after the shower");
  assert.ok(skies.some(s => level(s, "wind") > .8));
  assert.ok(skies.some(s => level(s, "sun") > .85 && level(s, "wet") < .1));
  assert.deepEqual(observations(input).map(s => s.variables), samples.map(s => s.variables));
  const neighborhood = inputFor(canalWard(1));
  assert.deepEqual(neighborhood.settings.environment, input.settings.environment);
  assert.equal(neighborhood.settings.ticks, 288);
});

test("city lighting and a seeded forecast can be added or removed independently and survive reopening", () => {
  const city: Society = canalMetropolis(1), read = (p: Society): SimWorld => parse(inputFor(p).world);
  configureWeather(city, { mode: "weighted", chance: 36, interval: 2 });
  const input = inputFor(city);
  const skies = (i: SessionInput) => observations(i, 35).map(s => s.variables.weather_front);
  assert.deepEqual(skies(input), skies(input));
  const files = must(city.worldFiles);
  files.Simfile = stringify({ ...parse(must(files.Simfile)), clock: { seed: "another-city", tick: "1s", sim_per_tick: "5m" } });
  assert.notDeepEqual(skies(input), skies(inputFor(city)));
  configureDaylight(city, false);
  assert.equal(daylightState(read(city)), "off");
  assert.equal(forecastState(city, read(city)).mode, "weighted");
  assert.ok(read(city).generators?.weather_05_sun, "the cloud forecast still works without daylight");
  configureDaylight(city, true);
  assert.equal(must(read(city).variables?.weather_sun?.derive).eq.includes("daylight_light"), true);
  configureWeather(city, null);
  const saved: Society = JSON.parse(JSON.stringify(city));
  assert.equal(forecastState(saved, read(saved)).mode, "off");
  assert.equal(inputFor(saved).settings.environment?.weather, false);
  assert.deepEqual(inputFor(saved).settings.capabilities, ["daylight"]);
  configureDaylight(saved, false);
  assert.equal(inputFor(saved).settings.ticks, 288);
  assert.equal(inputFor(saved).settings.capabilities, undefined);
});

test("a supplied world keeps its own duration, clock and forecast, including an explicit absence of weather", () => {
  const source: Society = canalWard(1);
  source.liveSession = { ticks: 4, startMinute: 510 };
  const actor = must(source.people[0]).id;
  const native: SimWorld = { simfile_version: "0.1", name: "native", spawnfile: "./Spawnfile",
    clock: { seed: "handwritten", tick: "7s", sim_per_tick: "90s" },
    places: { yard: { label: "Courtyard" } }, presence: { [actor]: "yard" },
    variables: { weather_rain: { scope: "global", initial: .13, range: "0..1" } } };
  const files = { Simfile: "# Author's forecast\n" + stringify(native) };
  source.worldFiles = files;
  const input = inputFor(source);
  assert.deepEqual(parse(input.world).variables, native.variables);
  assert.deepEqual(parse(input.world).clock, native.clock);
  assert.match(files.Simfile, /^# Author's forecast/);
  assert.equal(input.settings.ticks, 4);
  assert.equal(forecastState(source, native).mode, "native");
  assert.throws(() => configureWeather(source, null), /custom/);
  delete native.variables;
  files.Simfile = stringify(native);
  assert.equal(inputFor(source).settings.capabilities, undefined);
  installWorldPackage(source, "daylight");
  const first = observations(inputFor(source)).map(s => daylight(s.variables).minute);
  assert.deepEqual(first, [510, 511.5, 513, 514.5]);
});

test("a city without agents exports a working standalone Simfile and deterministic full day", () => {
  const city = { ...emptySociety("Empty quay"), projectType: "society", sceneRenderer: "metropolis" };
  const files = projectFiles(city), input = sessionInput(files);
  assert.equal(input.settings.worldOnly, true);
  assert.equal(input.settings.world, "Simfile");
  assert.equal(files.Spawnfile, undefined);
  assert.equal(input.settings.startMinute, 420);
  assert.equal(daylight(must(observations(input, 1)[0]).variables).minute, 420);
});

test("a design's opening daylight, known before its session compiles, is its first frame's", () => {
  for (const startMinute of [60, 330, 400, 720, 1100, undefined]) {
    const town: Society = canalMetropolis(1);
    if (startMinute !== undefined) town.liveSession = { ...town.liveSession, startMinute };
    const [first] = observations(inputFor(town), 1);
    assert.deepEqual(openingDaylight(town), daylight(must(first, "first sample").variables), "start " + startMinute);
  }
  const dark: Society = canalMetropolis(1);
  configureDaylight(dark, false);
  assert.equal(openingDaylight(dark), undefined, "no daylight package, nothing to light by");
});
