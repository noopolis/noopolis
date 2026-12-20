import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { ancientForecast, dayOf, lastAt, modernForecast, sunriseReading, type WeatherObservation } from "@noopolis/model";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { ForecastLog, skyNote } from "./forecast-log.ts";
import { forecastDay, headline, isWait, weatherDayOfYear } from "./forecast-products.ts";
import { newsroomOf } from "./newsroom-model.ts";
import { serviceCards } from "./systems-panel-model.ts";

// Real KNMI Schiphol readings of 13 October 2025 (the model's held-out year), sent as the live sky events a run sends:
// wind as a level of 14 m/s, direction the wind blows toward, rain in mm/h, and the daylight level.
const csv = readFileSync(new URL("../../../../model/src/forecast/knmi-240-2025.csv", import.meta.url), "utf8");
const oct13 = dayOf(2025, 10, 13);
const real: WeatherObservation[] = csv.trim().split("\n").slice(1).map((line) => line.split(",")).filter((c) => Number(c[0]) === oct13).map((c) => ({
  day: oct13, minute: Number(c[1]), cloud: Number(c[2]) / 8, from: c[3] ? Number(c[3]) : Number.NaN, wind: Number(c[4]) / 10,
  humidity: Number(c[5]) / 100, temperature: Number(c[6]) / 10, precip: Number(c[7]) / 10,
}));
const SUNRISE = 482, DUSK = 1133;
const note = (r: WeatherObservation, day = 0): unknown => ({
  projectId: "p", tick: r.minute, moment: { day, minute: r.minute }, light: r.minute >= SUNRISE && r.minute < DUSK ? 0.9 : 0.1,
  weather: { cloud: r.cloud, wind: r.wind / 14, direction: Number.isNaN(r.from) ? 0 : (r.from + 180) % 360, rain: 0, precip: r.precip, humidity: r.humidity, temperature: r.temperature },
});
const logUntil = (minute: number, readings = real): ForecastLog => {
  const log = new ForecastLog();
  for (const r of readings) if (r.minute <= minute) log.ingest(skyNote(note(r)) ?? assert.fail("note"));
  return log;
};
const amsterdam = registryWorld("society/amsterdam");

test("the weather office reports a real day as the model reads it, and waits for what it has not seen", () => {
  assert.equal(weatherDayOfYear(amsterdam), 105, "the climate run simulates mid-April");
  const early = forecastDay(amsterdam, logUntil(600));
  assert.ok(isWait(early) && /11:00/.test(early.wait), "before 11:00 there is no bulletin");
  const noon = forecastDay(amsterdam, logUntil(11 * 60));
  assert.ok(!isWait(noon));
  assert.deepEqual(noon.modern, modernForecast(real, 105), "the 11:00 bulletin is the model's own on the logged readings");
  assert.equal(noon.ancient, null);
  assert.match(noon.why.ancient ?? "", /noon/);
  assert.equal(noon.date, "16 Apr");
  const evening = forecastDay(amsterdam, logUntil(20 * 60));
  assert.ok(!isWait(evening));
  assert.equal(evening.sunrise, 540, "the first quarter logged after the light rose");
  assert.deepEqual(evening.ancient, ancientForecast(sunriseReading(real, 540), lastAt(real, 720)));
  assert.equal(evening.ancient?.call, "dry");
  assert.equal(evening.rainAt, null);
  assert.equal(evening.verdict?.sentence, "Both reports fit this day. One day cannot validate a probability.");
  assert.equal(headline(evening.modern ?? assert.fail("bulletin")), "A dry afternoon ahead");
});

test("a jump over 10:45 leaves no bulletin and says why; nothing is filled in", () => {
  const gap = forecastDay(amsterdam, logUntil(20 * 60, real.filter((r) => r.minute < 420 || r.minute > 700)));
  assert.ok(!isWait(gap));
  assert.equal(gap.modern, null);
  assert.match(gap.why.modern ?? "", /jumped past/);
});

test("a run that begins at 10:00 in daylight says so and promises tomorrow's reports", () => {
  const late = forecastDay(amsterdam, logUntil(20 * 60, real.filter((r) => r.minute >= 600)));
  assert.ok(!isWait(late));
  assert.equal(late.modern, null);
  assert.equal(late.why.modern, "The run began at 10:00, after the 07:45 reading it needs. Tomorrow's report is the first.");
  assert.equal(late.ancient, null);
  assert.equal(late.why.ancient, "The run began at 10:00 in daylight, after sunrise. Tomorrow's call is the first.");
});

test("the newsroom is the news organization in the project: Berlin's Clank & Slop, none in Amsterdam", () => {
  const berlin = registryWorld("society/scene-clank-and-slop");
  assert.equal(newsroomOf(berlin)?.name, "Clank & Slop");
  assert.equal(newsroomOf(amsterdam), null);
  const card = (project: typeof amsterdam) => serviceCards(project).cards.find((c) => c.id === "news");
  assert.equal(card(berlin)?.unavailable, undefined);
  assert.match(card(amsterdam)?.unavailable ?? "", /No newsroom/);
  assert.match(serviceCards(amsterdam).cards.find((c) => c.id === "weather")?.detail ?? "", /Forecasts and comparison/);
});
