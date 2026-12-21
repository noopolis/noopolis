import assert from "node:assert/strict";
import { test } from "vitest";
import { forecastState, simulatedForecast } from "@noopolis/model";
import { parseDocument } from "yaml";
import { berlinSociety } from "./berlin-society.ts";
import { gridSociety } from "./grid-sample.ts";
import { configureWeather, hasTodayWeather, todayForecast } from "../world/index.ts";

const answer = { current: { time: "2026-12-11T09:00", temperature_2m: 3, relative_humidity_2m: 96, dew_point_2m: 1.7, precipitation: 0,
  weather_code: 3, cloud_cover: 100, cloud_cover_low: 100, visibility: 4000, wind_speed_10m: 3, wind_direction_10m: 270 } };

test("today's weather asks only for the city's coordinates, keeps the simulated forecast and turns back to it", async () => {
  const project = berlinSociety(), asked: string[] = [];
  const ask: typeof fetch = async (url) => { asked.push(String(url)); return new Response(JSON.stringify(answer)); };
  const simulated = { mode: "climate", preset: "temperate", day: 340 };
  const forecast = await todayForecast(project, simulated, ask);
  assert.equal(asked.length, 1);
  assert.match(asked[0] ?? "", /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=52\.\d\d&longitude=13\.\d\d&current=/);
  configureWeather(project, forecast);
  const world = parseDocument(String(project.worldFiles?.Simfile)).toJS();
  assert.equal(forecastState(project, world).mode, "today");
  assert.equal(world.variables.weather_visibility.initial, 4000);
  configureWeather(project, simulatedForecast(project.liveWeather) ?? null);
  assert.equal(forecastState(project, parseDocument(String(project.worldFiles?.Simfile)).toJS()).mode, "climate");
});

test("without a connection or off a real map it fails, so the simulated weather stays", async () => {
  const offline: typeof fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(todayForecast(berlinSociety(), null, offline), /Failed to fetch/);
  const empty: typeof fetch = async () => new Response("{}");
  await assert.rejects(todayForecast(berlinSociety(), null, empty), /no current conditions/);
  assert.equal(hasTodayWeather(gridSociety()), false);
  await assert.rejects(todayForecast(gridSociety(), null, empty), /real city/);
});
