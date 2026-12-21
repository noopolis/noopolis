import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { amsterdamOffset, ancientForecast, dayOf, lastAt, modernForecast, sunTimes, type WeatherObservation } from "@noopolis/model";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { ForecastLog, skyNote } from "./forecast-log.ts";
import { forecastDay, headline, isWait, weatherDayOfYear } from "./forecast-products.ts";
import { newsroomOf } from "./newsroom-model.ts";
import { serviceCards } from "./systems-panel-model.ts";

// Real KNMI Schiphol readings of 13 October 2025 (the model's held-out year), sent as the live sky events a run sends:
// wind as a level of 14 m/s, direction the wind blows toward, rain in mm/h, and the daylight level.
const csv = readFileSync(new URL("../../../../model/src/forecast/knmi-240-2025.csv", import.meta.url), "utf8");
const readingsOf = (day: number): WeatherObservation[] => csv.trim().split("\n").slice(1).map((line) => line.split(",")).filter((c) => Number(c[0]) === day).map((c) => ({
  day, minute: Number(c[1]), cloud: Number(c[2]) / 8, from: c[3] ? Number(c[3]) : Number.NaN, wind: Number(c[4]) / 10,
  humidity: Number(c[5]) / 100, temperature: Number(c[6]) / 10, precip: Number(c[7]) / 10,
}));
// Schiphol's real sunrise and sunset that day, in local minutes.
const sun = (day: number): [number, number] => {
  const t = sunTimes(day, 52.3, 4.77) ?? assert.fail("sun"), at = amsterdamOffset(day) * 60;
  return [t.rise + at, t.set + at];
};
const oct13 = dayOf(2025, 10, 13);
const real = readingsOf(oct13);
const [SUNRISE, DUSK] = sun(oct13);
const note = (r: WeatherObservation, day = 0, [rise, set] = [SUNRISE, DUSK]): unknown => ({
  projectId: "p", tick: r.minute, moment: { day, minute: r.minute }, light: r.minute >= rise && r.minute < set ? 0.9 : 0.1,
  weather: { cloud: r.cloud, wind: r.wind / 14, direction: Number.isNaN(r.from) ? 0 : (r.from + 180) % 360, rain: 0, precip: r.precip, humidity: r.humidity, temperature: r.temperature },
});
// A run reads the sky every quarter: each hourly record held through its hour, as frames at :00, :15, :30 and :45.
const quarters = (readings: readonly WeatherObservation[]): WeatherObservation[] => readings.flatMap((r) => [0, 15, 30, 45].map((q) => ({ ...r, minute: r.minute + q })));
const logUntil = (minute: number, readings = real): ForecastLog => {
  const log = new ForecastLog();
  for (const r of quarters(readings)) if (r.minute <= minute) log.ingest(skyNote(note(r)) ?? assert.fail("note"));
  return log;
};
const amsterdam = registryWorld("society/amsterdam");

test("the weather office reports a real day as the model reads it, and waits for what it has not seen", () => {
  assert.equal(weatherDayOfYear(amsterdam), 105, "the climate run simulates mid-April");
  const early = forecastDay(amsterdam, logUntil(600));
  assert.ok(isWait(early) && /11:00/.test(early.wait), "before 11:00 there is no bulletin");
  const noon = forecastDay(amsterdam, logUntil(11 * 60));
  assert.ok(!isWait(noon));
  assert.deepEqual(noon.modern?.chances, modernForecast(real, 105).chances, "the same bulletin as on the hourly record");
  assert.deepEqual(noon.observed.modern, { earlier: 465, now: 645 }, "read at 07:45 and 10:45 themselves");
  assert.equal(noon.ancient, null);
  assert.match(noon.why.ancient ?? "", /noon/);
  assert.equal(noon.date, "16 Apr");
  const evening = forecastDay(amsterdam, logUntil(20 * 60));
  assert.ok(!isWait(evening));
  assert.equal(evening.sunrise, 495, "the first quarter logged after the light rose");
  const q = quarters(real);
  assert.deepEqual(evening.ancient, ancientForecast(q.find((r) => r.minute === 495), lastAt(q, 720)));
  assert.deepEqual(evening.observed, { modern: { earlier: 465, now: 645 }, sunrise: 495, noon: 720 });
  assert.equal(evening.ancient?.call, "dry");
  assert.equal(evening.rainAt, null);
  assert.equal(evening.verdict?.sentence, "Both reports fit this day. One day cannot validate a probability.");
  assert.equal(headline(evening.modern ?? assert.fail("bulletin")), "A dry afternoon ahead");
});

test("a real wet day, 1 November 2025: both reports call rain, rain falls from 11:00 and the newsroom leads with it", () => {
  const nov1 = dayOf(2025, 11, 1), wet = readingsOf(nov1), light = sun(nov1), doy = nov1 - dayOf(2025, 1, 1);
  const log = new ForecastLog();
  for (const r of quarters(wet)) log.ingest(skyNote(note(r, 0, light)) ?? assert.fail("note"));
  const day = forecastDay(amsterdam, log, doy);
  assert.ok(!isWait(day));
  assert.equal(day.date, "1 Nov");
  assert.deepEqual(day.modern?.chances, modernForecast(wet, doy).chances);
  assert.equal(day.ancient?.call, "likely");
  assert.equal(day.rainAt, 675, "the first quarter after the issue, in an hour KNMI records as wet");
  assert.equal(headline(day.modern ?? assert.fail("bulletin")), "Rain likely this afternoon");
  assert.ok(day.closed && day.verdict, "the day closes at the real dusk");
  assert.deepEqual(day.modern?.chances.map((c) => Math.round(c.chance * 100)), [62, 52, 48, 43, 40, 42]);
  assert.equal(day.verdict.sentence, "Both reports fit this day. One day cannot validate a probability.");
});

test("a jump over 10:45 leaves no bulletin and says why; nothing is filled in", () => {
  const gap = forecastDay(amsterdam, logUntil(20 * 60, real.filter((r) => r.minute < 420 || r.minute > 700)));
  assert.ok(!isWait(gap));
  assert.equal(gap.modern, null);
  assert.equal(gap.why.modern, "The clock jumped from before 11:00 to 12:00, so no bulletin was issued.");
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
