import assert from "node:assert/strict";
import { test } from "vitest";
import { normalizeForecast, sampleWeather, simulatedForecast, weatherDeclarations } from "./weather-package.ts";
import { openMeteoUrl, todayDeclarations, todayFromOpenMeteo, todayState, type TodayObservation } from "./weather-today.ts";

// Berlin on a grey December morning: a low deck at about 160 m and 4 km of visibility.
const berlin = { current: { time: "2026-12-11T09:00", temperature_2m: 3, relative_humidity_2m: 96, dew_point_2m: 1.7, precipitation: 0,
  weather_code: 3, cloud_cover: 100, cloud_cover_low: 100, visibility: 4000, wind_speed_10m: 3, wind_direction_10m: 270 } };

test("the request carries only the city's coordinates, rounded to about a kilometre", () => {
  const url = new URL(openMeteoUrl(52.520008, 13.404954));
  assert.equal(url.hostname, "api.open-meteo.com");
  assert.equal(url.searchParams.get("latitude"), "52.52");
  assert.equal(url.searchParams.get("longitude"), "13.40");
  assert.deepEqual([...url.searchParams.keys()].sort(), ["current", "latitude", "longitude", "timezone", "wind_speed_unit"]);
});

test("an observation becomes a weather state, a cloud base and a visibility", () => {
  const o = todayFromOpenMeteo(berlin);
  assert.ok(o);
  assert.ok(Math.abs(o.ceiling - 125 * 1.3) < 1, "the low deck at the condensation level: " + o.ceiling);
  assert.equal(o.visibility, 4000);
  assert.equal(o.direction, 90, "wind from the west blows toward the east");
  assert.equal(todayState(o), "low cloud");
  const fog = todayFromOpenMeteo({ current: { ...berlin.current, weather_code: 45, visibility: 150 } });
  assert.equal(fog && todayState(fog), "fog");
  assert.equal(fog?.ceiling, 0);
  const drizzle = todayFromOpenMeteo({ current: { ...berlin.current, weather_code: 53, precipitation: 0.3, cloud_cover_low: 20 } });
  assert.equal(drizzle && todayState(drizzle), "drizzle");
  const clear = todayFromOpenMeteo({ current: { ...berlin.current, weather_code: 0, cloud_cover: 5, cloud_cover_low: 0, visibility: 30000 } });
  assert.equal(clear && todayState(clear), "clear");
  assert.equal(todayFromOpenMeteo({ current: { time: "x" } }), null, "no observation without temperature, humidity and code");
  assert.equal(todayFromOpenMeteo("offline"), null);
});

test("today's forecast holds the observation still, keeps the simulated forecast and reads back as the frame's weather", () => {
  const observed = todayFromOpenMeteo(berlin) as TodayObservation;
  const simulated = { mode: "climate", preset: "temperate", day: 340 };
  const forecast = normalizeForecast({ mode: "today", observed, fallback: simulated });
  assert.deepEqual(simulatedForecast(forecast), { mode: "climate", pattern: forecast.pattern, interval: forecast.interval, chance: forecast.chance, preset: "temperate", day: 340 });
  assert.equal(simulatedForecast(simulated), simulated);
  assert.throws(() => normalizeForecast({ mode: "today" }), /no observation/);
  const spec = weatherDeclarations(forecast);
  assert.deepEqual(spec, todayDeclarations(observed, false));
  assert.deepEqual(spec.generators, {}, "nothing moves it");
  const variables = Object.fromEntries(Object.entries(spec.variables).map(([name, v]) => [name, v.initial]));
  const reading = sampleWeather(variables);
  assert.equal(reading?.ceiling, observed.ceiling);
  assert.equal(reading?.visibility, 4000);
  assert.equal(reading?.deck, 1);
  assert.equal(reading?.temperature, 3);
});

test("a fixed sequence takes the air states, and the four older states declare what they always did", () => {
  const air = weatherDeclarations({ mode: "scripted", pattern: ["lowcloud", "haze"], interval: 60, chance: 0 });
  for (const name of ["weather_ceiling", "weather_haze", "weather_deck", "weather_fog", "weather_drizzle"]) assert.ok(air.variables[name], name);
  const plain = weatherDeclarations({ mode: "scripted", pattern: ["sun", "rain"], interval: 60, chance: 0 });
  assert.equal(plain.variables["weather_ceiling"], undefined, "no air variables without an air state");
  assert.throws(() => normalizeForecast({ mode: "weighted", pattern: ["fog"] }), /forecast steps/);
});
