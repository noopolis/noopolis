import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse, stringify } from "yaml";
import { canalMetropolis, canalWard } from "./canal-ward.js";
import { daylightState, forecastState } from "./city-environment.js";
import { sampleDaylight } from "./daylight-package.js";
import { engineModule } from "./live-engine.js";
import { sessionInput } from "./live-input.js";
import { emptySociety } from "./model.js";
import { configureDaylight, configureWeather, installWorldPackage } from "./simulation.js";
import { projectFiles } from "./spawnfile.js";
import { sampleWeather } from "./weather-package.js";

const dir = await mkdtemp(join(tmpdir(), "noopolis-day-"));
test.after(() => rm(dir, { recursive: true, force: true }));
const module = join(dir, "engine.mjs");
await writeFile(module, engineModule());
const { createSession } = await import(pathToFileURL(module));
const inputFor = project => sessionInput(projectFiles(project));
const observations = (input, count = input.settings.ticks) => {
  const session = createSession(input);
  return Array.from({ length: count }, () => session.step().sample);
};

test("a generated city's first complete day uses the native clock, all lighting phases and evolving weather", () => {
  const town = canalMetropolis(1), input = inputFor(town), samples = observations(input);
  assert.equal(samples.length, 288);
  assert.deepEqual(input.settings.capabilities, ["weather", "daylight"]);
  assert.deepEqual([...new Set(samples.map(s => sampleDaylight(s.variables).phase))], ["day", "dusk", "night", "dawn"]);
  assert.deepEqual(new Set(samples.map(s => s.variables.weather_front)), new Set([0, 1, 2, 3]));
  for (const [index, sample] of samples.entries()) {
    const day = sampleDaylight(sample.variables);
    assert.equal(sample.sim_time, 300 * index);
    assert.equal(day.minute, (440 + index * 5) % 1440);
    assert.equal(day.minute, sample.variables.local_minute);
    if (day.phase === "night") assert.equal(sample.variables.weather_sun, 0);
  }
  const skies = samples.map(s => sampleWeather(s.variables));
  assert.ok(skies.some(s => s.rain > .95 && s.wet > .95 && s.cloud > .95));
  assert.ok(skies.some(s => s.rain < .05 && s.wet > .5), "pavement stays wet after the shower");
  assert.ok(skies.some(s => s.wind > .8));
  assert.ok(skies.some(s => s.sun > .85 && s.wet < .1));
  assert.deepEqual(observations(input).map(s => s.variables), samples.map(s => s.variables));
  const neighborhood = inputFor(canalWard(1));
  assert.deepEqual(neighborhood.settings.environment, input.settings.environment);
  assert.equal(neighborhood.settings.ticks, 288);
});

test("city lighting and a seeded forecast can be added or removed independently and survive reopening", () => {
  const city = canalMetropolis(1), read = p => parse(inputFor(p).world);
  configureWeather(city, { mode: "weighted", chance: 36, interval: 2 });
  const input = inputFor(city);
  const skies = i => observations(i, 35).map(s => s.variables.weather_front);
  assert.deepEqual(skies(input), skies(input));
  city.worldFiles.Simfile = stringify({ ...parse(city.worldFiles.Simfile), clock: { seed: "another-city", tick: "1s", sim_per_tick: "5m" } });
  assert.notDeepEqual(skies(input), skies(inputFor(city)));
  configureDaylight(city, false);
  assert.equal(daylightState(read(city)), "off");
  assert.equal(forecastState(city, read(city)).mode, "weighted");
  assert.ok(read(city).generators.weather_05_sun, "the cloud forecast still works without daylight");
  configureDaylight(city, true);
  assert.equal(read(city).variables.weather_sun.derive.eq.includes("daylight_light"), true);
  configureWeather(city, null);
  const saved = JSON.parse(JSON.stringify(city));
  assert.equal(forecastState(saved, read(saved)).mode, "off");
  assert.equal(inputFor(saved).settings.environment.weather, false);
  assert.deepEqual(inputFor(saved).settings.capabilities, ["daylight"]);
  configureDaylight(saved, false);
  assert.equal(inputFor(saved).settings.ticks, 288);
  assert.equal(inputFor(saved).settings.capabilities, undefined);
});

test("a supplied world keeps its own duration, clock and forecast, including an explicit absence of weather", () => {
  const source = canalWard(1);
  source.liveSession = { ticks: 4, startMinute: 510 };
  const actor = source.people[0].id;
  const native = { simfile_version: "0.1", name: "native", spawnfile: "./Spawnfile",
    clock: { seed: "handwritten", tick: "7s", sim_per_tick: "90s" },
    places: { yard: { label: "Courtyard" } }, presence: { [actor]: "yard" },
    variables: { weather_rain: { scope: "global", initial: .13, range: "0..1" } } };
  source.worldFiles = { Simfile: "# Author's forecast\n" + stringify(native) };
  const input = inputFor(source);
  assert.deepEqual(parse(input.world).variables, native.variables);
  assert.deepEqual(parse(input.world).clock, native.clock);
  assert.match(source.worldFiles.Simfile, /^# Author's forecast/);
  assert.equal(input.settings.ticks, 4);
  assert.equal(forecastState(source, native).mode, "native");
  assert.throws(() => configureWeather(source, null), /custom/);
  delete native.variables;
  source.worldFiles.Simfile = stringify(native);
  assert.equal(inputFor(source).settings.capabilities, undefined);
  installWorldPackage(source, "daylight");
  const first = observations(inputFor(source)).map(s => sampleDaylight(s.variables).minute);
  assert.deepEqual(first, [510, 511.5, 513, 514.5]);
});

test("a city without agents exports a working standalone Simfile and deterministic full day", () => {
  const city = { ...emptySociety("Empty quay"), projectType: "society", sceneRenderer: "metropolis" };
  const files = projectFiles(city), input = sessionInput(files);
  assert.equal(input.settings.worldOnly, true);
  assert.equal(input.settings.world, "Simfile");
  assert.equal(files.Spawnfile, undefined);
  assert.equal(input.settings.startMinute, 420);
  assert.equal(sampleDaylight(observations(input, 1)[0].variables).minute, 420);
});
