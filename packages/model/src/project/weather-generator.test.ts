import { test } from "vitest";
import assert from "node:assert/strict";
import { stringify } from "yaml";
import { amsterdamClimate, climatePreset, climatePresets, florenceClimate, seasonalCurve, seasonalValue, temperateClimate } from "./weather-climate.ts";
import { climateDeclarations, SHOWER_CELLS } from "./weather-generator.ts";
import { cityForecast, normalizeForecast, sampleWeather, weatherDeclarations } from "./weather-package.ts";

test("the climate generator declares every variable it writes, in a compact world fragment", () => {
  for (const preset of climatePresets) {
    const { variables, generators } = climateDeclarations(preset, { tick: 5, day: 105, hour: 7 });
    for (const [id, generator] of Object.entries(generators)) {
      assert.ok(id.startsWith("weather_"), id);
      assert.ok(variables[generator.variable], id + " writes " + generator.variable);
      assert.equal(variables[generator.variable]?.derive, undefined, id + " writes a derived variable");
    }
    // Cities live near the 1 MB world cap: the weather stays a small share of it.
    assert.ok(Buffer.byteLength(stringify({ variables, generators })) < 28_000);
    assert.deepEqual(climateDeclarations(preset, { tick: 5, day: 105, hour: 7 }), { variables, generators });
  }
});

test("rates scale with the tick, so every tick length draws the same climate", () => {
  const regime = (tick: number) => JSON.stringify(climateDeclarations(amsterdamClimate, { tick, day: 0, hour: 0 }).generators.weather_01_regime);
  // The hour's share of a tick multiplies every hourly rate.
  assert.ok(regime(5).includes("* 0.001388889)") && regime(900).includes("* 0.25)"));
});

test("the seasonal curves pass near every monthly table", () => {
  const athensClimate = climatePreset("athens")!;
  const pompeiiClimate = climatePreset("pompeii")!;
  for (const table of [amsterdamClimate.temperature, florenceClimate.temperature, athensClimate.temperature, pompeiiClimate.temperature, temperateClimate.humidity]) {
    const curve = seasonalCurve(table);
    table.forEach((value, m) => assert.ok(Math.abs(seasonalValue(curve, [15, 45, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349][m] ?? 0) - value) < 2.2));
  }
});

test("a climate forecast names a known preset and a day of the year", () => {
  assert.deepEqual(normalizeForecast({ mode: "climate", preset: "amsterdam" }), { ...normalizeForecast(), mode: "climate", preset: "amsterdam", day: 105 });
  assert.equal(normalizeForecast(cityForecast).preset, "temperate");
  assert.throws(() => normalizeForecast({ mode: "climate", preset: "atlantis" }), /Choose a climate/);
  assert.throws(() => normalizeForecast({ mode: "climate", day: 365 }), /starting day/);
  assert.ok(weatherDeclarations({ mode: "climate", preset: "amsterdam" }, false, { tick: 60, minute: 0 }).generators.weather_01_regime);
});

test("a sample carries the front, the shower cells and the air beside the six levels", () => {
  const { variables } = climateDeclarations(temperateClimate, { tick: 300, day: 0, hour: 0 });
  const values = Object.fromEntries(Object.entries(variables).map(([id, v]) => [id, v.initial ?? 0]));
  const reading = sampleWeather({ ...values, weather_front_edge: 3, weather_c1_rate: 4 });
  assert.equal(reading?.front?.edge, 3);
  assert.equal(reading?.cells?.length, SHOWER_CELLS);
  assert.equal(reading?.cells?.[1]?.rate, 4);
  assert.equal(typeof reading?.temperature, "number");
  assert.equal(sampleWeather({ weather_cloud: 1 }), undefined);
});
