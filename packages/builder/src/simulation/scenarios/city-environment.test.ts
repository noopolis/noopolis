import assert from "node:assert/strict";
import { test, afterAll } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse, stringify } from "yaml";
import { gridSociety, metropolisGrid } from "../catalog/index.ts";
import { daylightState, forecastState, type SimWorld, type Society } from "@noopolis/model";
import { openingDaylight, sampleDaylight } from "@noopolis/model";
import { engineModule, sessionInput, type SessionInput } from "../live/index.ts";
import { emptySociety } from "@noopolis/model";
import { configureDaylight, configureWeather, installWorldPackage } from "../world/index.ts";
import { projectFiles } from "../export/index.ts";
import { sampleWeather } from "@noopolis/model";
import { must, type Engine } from "../world/world-test-support.ts";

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

test("a generated city's first complete day uses the native clock, all lighting phases and evolving weather", () => {
  const town: Society = gridSociety(1, { layout: "metropolis" }), input = inputFor(town), samples = observations(input);
  assert.equal(samples.length, 17280);
  assert.deepEqual(input.settings.capabilities, ["weather", "daylight"]);
  assert.deepEqual([...new Set(samples.map(s => daylight(s.variables).phase))], ["day", "dusk", "night", "dawn"]);
  for (const [index, sample] of samples.entries()) {
    const day = daylight(sample.variables);
    assert.equal(sample.sim_time, 5 * index);
    const expected = (input.settings.startMinute + index * (5 / 60)) % 1440;
    assert.ok(Math.abs(day.minute - expected) < 1e-4, `tick ${index}: ${day.minute} vs ${expected}`);
    assert.ok(Math.abs(day.minute - (sample.variables.local_minute ?? NaN)) < 1e-6);
    if (day.phase === "night") assert.ok((sample.variables.weather_sun ?? 1) <= 0.00001);
  }
  // Cities draw their weather from the temperate climate: a front, shower cells, air and fog in every sample.
  const skies = samples.map(s => must(sampleWeather(s.variables), "weather"));
  assert.ok(skies.every(s => s.cells?.length === 4 && s.front && Number.isFinite(s.temperature) && Number.isFinite(s.fog)));
  assert.ok(new Set(skies.map(s => s.cloud)).size > 10 && new Set(skies.map(s => s.temperature)).size > 10, "the sky and the air change through the day");
  assert.ok(skies.every(s => s.rain >= 0 && s.rain <= 1 && s.wet >= 0 && s.wet <= 1 && s.direction >= 0 && s.direction < 360));
  assert.deepEqual(observations(input).map(s => s.variables), samples.map(s => s.variables));
  const neighborhood = inputFor(gridSociety(1));
  assert.deepEqual(neighborhood.settings.environment, input.settings.environment);
  assert.equal(neighborhood.settings.ticks, 17280);
});

test("city lighting and a seeded forecast can be added or removed independently and survive reopening", () => {
  const city: Society = metropolisGrid(1), read = (p: Society): SimWorld => parse(inputFor(p).world);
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
  const source: Society = gridSociety(1);
  source.liveSession = { ticks: 4, startMinute: 510 };
  const actor = must(source.people[0]).id;
  const native: SimWorld = { simfile_version: "0.2", name: "native", spawnfile: "./Spawnfile",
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
    const town: Society = metropolisGrid(1);
    if (startMinute !== undefined) town.liveSession = { ...town.liveSession, startMinute };
    const [first] = observations(inputFor(town), 1);
    assert.deepEqual(openingDaylight(town), daylight(must(first, "first sample").variables), "start " + startMinute);
  }
  const dark: Society = metropolisGrid(1);
  configureDaylight(dark, false);
  assert.equal(openingDaylight(dark), undefined, "no daylight package, nothing to light by");
});
