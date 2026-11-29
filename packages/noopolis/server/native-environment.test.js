import test from "node:test";
import assert from "node:assert/strict";
import { parse, stringify } from "yaml";
import { canalMetropolis } from "@noopolis/builder/canal-ward.js";
import { configureDaylight, configureWeather } from "@noopolis/builder/simulation.js";
import { projectFiles } from "@noopolis/builder/spawnfile.js";
import { nativeWorldFiles } from "./native.js";

async function open(files) {
  const target = canalMetropolis(1);
  await nativeWorldFiles(target, p => files[p], new Set());
  return target;
}

test("reopening the 200-agent pedestrian city preserves its compact source and route comments", async () => {
  const files = projectFiles(canalMetropolis()), generated = files["preview/Simfile"];
  const original = generated.replace("spawnfile: ../Spawnfile", "spawnfile: '../Spawnfile' # local cast");
  assert.notEqual(original.length, generated.length);
  const saved = await open({ ...files, "preview/Simfile": original }), moved = saved.worldFiles.Simfile;
  assert.ok(Buffer.byteLength(moved) <= 1024 * 1024, "the opened city fits the browser engine");
  assert.ok(moved === original.replace("'../Spawnfile'", "'./Spawnfile'"), "only the relative path changes");
});

test("a native-only export keeps its editable forecast, disabled choices and authored replacements", async () => {
  const city = canalMetropolis(1);
  configureWeather(city, { mode: "weighted", interval: 2, chance: 71 });
  const files = projectFiles(city);
  const saved = await open(files);
  assert.deepEqual(saved.liveWeather, city.liveWeather);
  assert.equal(saved.liveSession.daylight, true);
  assert.equal(saved.liveSession.ticks, 288);
  const preview = parse(files["preview/Simfile"]);
  preview.generators.custom_forecast = { kind: "deterministic", variable: "weather_rain", set_eq: ".63" };
  const changed = await open({ ...files, "preview/Simfile": stringify(preview) });
  assert.equal(changed.liveWeather, undefined, "the imported Simfile takes precedence over old weather metadata");
  assert.match(changed.worldFiles.Simfile, /custom_forecast/);
  configureWeather(city, null);
  configureDaylight(city, false);
  const off = await open(projectFiles(city)), again = projectFiles(off);
  assert.equal(off.liveSession.weather, false);
  assert.equal(off.liveSession.daylight, false);
  assert.deepEqual(JSON.parse(again["live-session.json"]).environment, { weather: false, daylight: false });
  assert.equal(parse(again.Simfile).variables.weather_rain, undefined);
});
