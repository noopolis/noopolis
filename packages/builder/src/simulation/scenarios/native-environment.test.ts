import { test } from "vitest";
import assert from "node:assert/strict";
import { parse, stringify } from "yaml";
import type { ProjectFiles, Society } from "@noopolis/model";
import { nativeWorldFiles } from "@noopolis/model/folder";
import { metropolisGrid } from "../catalog/index.ts";
import { configureDaylight, configureWeather } from "../world/index.ts";
import { projectFiles } from "../export/io.ts";

const city = (households?: number): Society => metropolisGrid(households);
function text(files: ProjectFiles, name: string): string {
  const value = files[name];
  assert.ok(typeof value === "string", "Expected the text file " + name);
  return value;
}

async function open(files: ProjectFiles): Promise<Society> {
  const target = city(1);
  await nativeWorldFiles(target, async (p) => {
    const value = files[p];
    return typeof value === "string" ? value : undefined;
  }, new Set());
  return target;
}

test("reopening the full Berlin grid city preserves its compact source and route comments", async () => {
  const files = projectFiles(city()), generated = text(files, "preview/Simfile");
  // A city this large may only fit the cap as flow YAML, one line per entry, where a comment would end the entry.
  const flow = generated.startsWith("{");
  const original = flow ? generated.replace('spawnfile: "../Spawnfile"', "spawnfile: '../Spawnfile'")
    : generated.replace("spawnfile: ../Spawnfile", "spawnfile: '../Spawnfile' # local cast");
  assert.notEqual(original, generated);
  const saved = await open({ ...files, "preview/Simfile": original }), moved = saved.worldFiles?.Simfile ?? "";
  assert.ok(Buffer.byteLength(moved) <= 1024 * 1024, "the opened city fits the browser engine");
  assert.ok(moved === original.replace("'../Spawnfile'", "'./Spawnfile'"), "only the relative path changes");
});

test("a native-only export keeps its editable forecast, disabled choices and authored replacements", async () => {
  const town = city(1);
  configureWeather(town, { mode: "weighted", interval: 2, chance: 71 });
  const files = projectFiles(town);
  const saved = await open(files);
  assert.deepEqual(saved.liveWeather, town.liveWeather);
  assert.equal(saved.liveSession?.daylight, true);
  assert.equal(saved.liveSession?.ticks, 17280);
  const preview = parse(text(files, "preview/Simfile")) as { generators: Record<string, unknown> };
  preview.generators.custom_forecast = { kind: "deterministic", variable: "weather_rain", set_eq: ".63" };
  const changed = await open({ ...files, "preview/Simfile": stringify(preview) });
  assert.equal(changed.liveWeather, undefined, "the imported Simfile takes precedence over old weather metadata");
  assert.match(changed.worldFiles?.Simfile ?? "", /custom_forecast/);
  configureWeather(town, null);
  configureDaylight(town, false);
  const off = await open(projectFiles(town)), again = projectFiles(off);
  assert.equal(off.liveSession?.weather, false);
  assert.equal(off.liveSession?.daylight, false);
  assert.deepEqual(JSON.parse(text(again, "live-session.json")).environment, { weather: false, daylight: false });
  assert.equal((parse(text(again, "Simfile")) as { variables: Record<string, unknown> }).variables.weather_rain, undefined);
});
