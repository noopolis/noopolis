import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { ancientForecast, sunriseReading } from "./ancient-method.ts";
import { MODERN_MODEL, modernForecast, modernInputs } from "./modern-method.ts";
import { amsterdamOffset, byDay, dayOf, fromRunWeather, lastAt, readKnmiHourly, type WeatherObservation } from "./observations.ts";
import { sunTimes } from "./solar.ts";
import { hourlyOutcome, judgeDay, methodSkill, wetBetween } from "./verification.ts";

// Real KNMI Schiphol readings for 2025, the year the fitting script held out (local 04:00 to 21:00).
const rows = readFileSync(new URL("./knmi-240-2025.csv", import.meta.url), "utf8").trim().split("\n").slice(1).map((line): WeatherObservation => {
  const [day, minute, octas, from, wind, u, t, rain] = line.split(",");
  return { day: Number(day), minute: Number(minute), cloud: Number(octas) / 8, from: from ? Number(from) : Number.NaN, wind: Number(wind) / 10,
    humidity: Number(u) / 100, temperature: Number(t) / 10, precip: Number(rain) / 10 };
});
const days = byDay(rows);
const doy = (day: number): number => day - dayOf(2025, 1, 1);
const sun = (day: number): { rise: number; set: number } => {
  const s = sunTimes(day, 52.37, 4.89), offset = amsterdamOffset(day) * 60;
  assert.ok(s);
  return { rise: s.rise + offset, set: s.set + offset };
};

test("a KNMI row moves from UT to the Amsterdam clock and keeps the station's units", () => {
  const [winter, summer] = readKnmiHourly([
    "# STN,YYYYMMDD,   HH,   DD,   FH,   FF,   FX,    T, T10N,   TD,   SQ,    Q,   DR,   RH,    P,   VV,    N,    U",
    "  240,20250115,   11,  230,   52,   60,   90,   61,     ,   40,    0,    0,    0,   -1, 9929,   84,    9,   89",
    "  240,20250715,   11,    0,    0,   60,   90,  201,     ,   40,    0,    0,    5,   12, 9929,   84,    3,   60",
  ].join("\n"));
  assert.deepEqual(winter, { day: dayOf(2025, 1, 15), minute: 720, cloud: 1, from: 230, wind: 5.2, humidity: 0.89, temperature: 6.1, precip: 0 });
  assert.deepEqual(summer, { day: dayOf(2025, 7, 15), minute: 780, cloud: 3 / 8, from: Number.NaN, wind: 0, humidity: 0.6, temperature: 20.1, precip: 1.2 });
});

test("on the real held-out year the modern bulletin beats climatology and another day's readings do not", () => {
  const judged = (shuffle: boolean) => methodSkill([...days].flatMap(([day, list], n, all) => {
    const source = shuffle ? all[(n * 7919 + 13) % all.length]?.[1] ?? list : list;
    try {
      const rained = wetBetween(list, 720, sun(day).set);
      if (rained === null) return [];
      return [{ modern: modernForecast(source, doy(day)), hours: hourlyOutcome(list), rainedBeforeDusk: rained,
        ancient: ancientForecast(sunriseReading(source, sun(day).rise), lastAt(source, 720)).call }];
    } catch { return []; }
  }), MODERN_MODEL.climatology);
  const real = judged(false), control = judged(true);
  assert.ok(real.days >= 360, `${real.days} days`);
  assert.ok(real.skill > 0.05, `modern skill ${real.skill}`);
  assert.ok(control.skill < 0, `negative control skill ${control.skill}`);
  // The ancient calls order the days: rain came most often after "likely" and least after "dry".
  const rate = (call: "dry" | "possible" | "likely"): number => real.ancient[call].rained / real.ancient[call].days;
  assert.ok(rate("dry") < rate("possible") && rate("possible") < rate("likely"), JSON.stringify(real.ancient));
  const shuffled = (call: "dry" | "likely"): number => control.ancient[call].rained / control.ancient[call].days;
  assert.ok(rate("likely") - rate("dry") > 2 * Math.abs(shuffled("likely") - shuffled("dry")), JSON.stringify(control.ancient));
});

test("13 October 2025: overcast with a northeast wind and no rain, and both reports fit", () => {
  const day = dayOf(2025, 10, 13), list = days.get(day) ?? [];
  const modern = modernForecast(list, doy(day)), ancient = ancientForecast(sunriseReading(list, sun(day).rise), lastAt(list, 720));
  assert.deepEqual(modern.chances.map((c) => Math.round(c.chance * 100)), [5, 7, 8, 8, 8, 11]);
  assert.equal(modern.readAt, 600);
  assert.deepEqual([ancient.call, ancient.wind, ancient.sky, ancient.earlier], ["dry", "NE wind", "Overcast", "Sunrise · Light wind"]);
  const verdict = judgeDay(list, ancient, modern, 660, sun(day).set);
  assert.equal(verdict.rainAt, null);
  assert.equal(verdict.sentence, "Both reports fit this day. One day cannot validate a probability.");
});

test("no reading, no forecast; readings after 10:45 never change the bulletin", () => {
  const day = dayOf(2025, 10, 13), list = days.get(day) ?? [];
  assert.throws(() => modernForecast(list.filter((r) => r.minute > 645), doy(day)), /readings at 10:45/);
  assert.throws(() => ancientForecast(sunriseReading(list, sun(day).rise), undefined), /noon reading/);
  const later = list.map((r) => r.minute > 645 ? { ...r, cloud: 1, humidity: 1, precip: 9 } : r);
  assert.deepEqual(modernForecast(later, doy(day)), modernForecast(list, doy(day)));
});

test("the bulletin reads the latest readings at or before 10:45 and 07:45, and only fresh ones", () => {
  const day = days.get(dayOf(2025, 10, 13)) ?? assert.fail("day");
  assert.deepEqual([modernInputs(day).now?.minute, modernInputs(day).before?.minute], [600, 420], "hourly records: the 10:00 and 07:00 hours");
  const morning = day.filter((r) => r.minute <= 480);
  assert.equal(modernInputs(morning).now, undefined, "a record that ends at 08:00 has no 10:45 reading");
  assert.throws(() => modernForecast(morning, doy(dayOf(2025, 10, 13))), /10:45 and 07:45/);
  assert.equal(modernInputs(day, 15).now, undefined, "an hourly record is not fresh enough for a run's quarter window");
  const quarter = day.flatMap((r) => [0, 15, 30, 45].map((q) => ({ ...r, minute: r.minute + q })));
  assert.deepEqual([modernInputs(quarter, 15).now?.minute, modernInputs(quarter, 15).before?.minute], [645, 465]);
});

test("a run's sample becomes a reading: wind level to m/s, blowing toward to coming from, rain level to mm/h", () => {
  const r = fromRunWeather(2, 645, { cloud: 0.9, wind: 0.5, direction: 45, rain: 1 - Math.exp(-1), humidity: 0.8, temperature: 11 });
  assert.equal(r.wind, 7);
  assert.equal(r.from, 225);
  assert.ok(Math.abs(r.precip - 2.5) < 1e-9);
  assert.ok(Number.isNaN(fromRunWeather(0, 0, { cloud: 0, wind: 0.01, direction: 90, rain: 0 }).from), "calm air has no direction");
});
