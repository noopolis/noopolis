import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamClimate, climateDeclarations, climateRecorder, sampleWeather, weatherAt, type ClimatePreset, type MonthlyClimate } from "@noopolis/model";
import type { SessionInput, SimSample } from "../live/index.ts";
import { loadEngine, must } from "./world-test-support.ts";

const { createSession } = await loadEngine();

// Run the climate generator alone through the bundled Simfile engine.
function run(preset: ClimatePreset, tick: number, ticks: number, seed: string, each: (sample: SimSample) => void, day = 0, hour = 0): void {
  const world = { simfile_version: "0.2", name: "climate", clock: { seed, tick: "1s", sim_per_tick: tick + "s" },
    ...climateDeclarations(preset, { tick, day, hour }) };
  const input: SessionInput = { settings: { version: 1, world: "Simfile", ticks, startMinute: 0, warnings: [], worldOnly: true },
    world: JSON.stringify(world), manifests: {}, seed, organizationRoot: "", publicVariables: [], places: {} };
  const session = createSession(input);
  for (let i = 0; i < ticks; i++) each(session.step().sample);
}

// KNMI daily series 1991-2020, Schiphol (station 240): monthly means of the daily values (docs/weather.md).
const normals = {
  temperature: [3.8, 4.1, 6.5, 9.8, 13.3, 16.0, 18.1, 18.0, 15.1, 11.3, 7.4, 4.6],
  range: [5.0, 5.9, 7.4, 9.1, 9.2, 9.0, 9.0, 9.1, 8.2, 7.0, 5.6, 5.0],
  rainDays: [18.0, 16.0, 14.7, 12.9, 12.8, 13.3, 15.0, 15.5, 15.4, 17.1, 19.1, 19.2],
  total: [66.5, 54.7, 51.8, 39.6, 53.9, 64.8, 82.3, 98.6, 84.4, 86.8, 85.3, 81.7],
  rainHours: [69.9, 61.7, 51.9, 39.3, 41.3, 39.8, 42.2, 43.1, 52.2, 64.2, 73.7, 78.6],
  fogDays: [5.0, 4.4, 3.3, 2.0, 1.0, 1.2, 1.4, 2.0, 3.1, 3.5, 4.4, 5.5],
  wind: [6.0, 5.8, 5.5, 4.8, 4.7, 4.5, 4.4, 4.2, 4.3, 4.9, 5.1, 5.6],
  humidity: [87.3, 84.9, 81.0, 75.6, 74.5, 76.3, 77.2, 78.3, 81.8, 84.9, 88.4, 88.5],
  // Share of days by vector-mean wind direction: N, NE, E, SE, S, SW, W, NW.
  sectors: [7.3, 11.1, 9.2, 7.9, 14.2, 23.3, 16.2, 10.8],
};
const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

// Year-to-year standard deviations in the same series: monthly, then for the year and each season's total.
const spread = {
  temperature: [2.04, 2.15, 1.5, 1.46, 1.58, 1.14, 1.51, 1.22, 1.27, 1.51, 1.57, 2.07], annualTemperature: 0.72,
  range: [0.47, 0.92, 1.11, 1.22, 0.82, 0.91, 1.15, 0.93, 0.96, 0.76, 0.62, 0.51],
  rainDays: [5.21, 4.41, 4.53, 5.46, 3.31, 4.73, 5.17, 5.22, 4.81, 4.66, 5.0, 5.1], annualRainDays: 19.6,
  annualTotal: 142.1, seasonTotal: [54.5, 46.8, 82.6, 78.9], rainHours: 94.1, fogDays: 12.4,
  humidity: [1.97, 3.79, 4.09, 5.36, 3.89, 3.83, 4.88, 3.25, 3.12, 2.41, 2.19, 2.25],
  wind: [1.14, 1.11, 0.89, 0.48, 0.45, 0.47, 0.49, 0.49, 0.58, 0.73, 0.83, 0.9],
};
// A simulated stretch of years may depart from the normals by `k` of its own standard deviations, the observed
// year-to-year deviation shrunk by the square root of the years: k = 2 for one year (95%), 2.5 for a decade. The
// floors allow for the model itself: the two-harmonic seasonal curves miss some monthly normals by up to 1.6.
interface Tolerances { k: number; years: number }
const floors = { temperature: 0.6, range: 0.5, rainDays: 2, humidity: 2, wind: 0.3 };

// Every departure from the normals beyond its tolerance, as a readable line.
function departures(year: MonthlyClimate, { k, years }: Tolerances): string[] {
  const out: string[] = [], scale = k / Math.sqrt(years);
  const within = (label: string, actual: number, expected: number, allowed: number): void => {
    if (!(Math.abs(actual - expected) <= allowed)) out.push(`${label}: ${actual.toFixed(2)} against ${expected.toFixed(2)} (tolerance ${allowed.toFixed(2)})`);
  };
  const months = (label: keyof typeof floors, actual: readonly number[], times = 1) =>
    actual.forEach((value, m) => within(label + " in month " + (m + 1), value * times, normals[label][m] ?? 0,
      Math.max(floors[label], scale * (spread[label][m] ?? 0))));
  within("annual mean temperature", sum(year.temperature) / 12, sum(normals.temperature) / 12, Math.max(0.3, scale * spread.annualTemperature));
  months("temperature", year.temperature);
  months("range", year.range);
  within("rain days in the year", sum(year.rainDays), sum(normals.rainDays), scale * spread.annualRainDays);
  months("rainDays", year.rainDays);
  within("rain in the year (mm)", sum(year.total), sum(normals.total), scale * spread.annualTotal);
  for (const [i, [name, season]] of ([["winter", [11, 0, 1]], ["spring", [2, 3, 4]], ["summer", [5, 6, 7]], ["autumn", [8, 9, 10]]] as const).entries()) {
    const pick = (values: readonly number[]) => sum(season.map(m => values[m] ?? 0));
    within("rain in " + name + " (mm)", pick(year.total), pick(normals.total), scale * (spread.seasonTotal[i] ?? 0));
  }
  within("hours of rain in the year", sum(year.rainHours), sum(normals.rainHours), scale * spread.rainHours);
  within("fog days in the year", sum(year.fogDays), sum(normals.fogDays), scale * spread.fogDays);
  months("wind", year.wind);
  months("humidity", year.humidity, 100);
  // The prevailing wind: south-west or west most often, and south to west on about half the days.
  const sectors = year.sectors.map(share => share * 100), top = sectors.indexOf(Math.max(...sectors));
  if (top !== 5 && top !== 6) out.push("the commonest wind comes from sector " + top + ": " + sectors.map(s => s.toFixed(1)).join(" "));
  within("days with wind from S, SW or W (%)", (sectors[4] ?? 0) + (sectors[5] ?? 0) + (sectors[6] ?? 0), 53.7, years > 1 ? 6 : 10);
  return out;
}

function simulate(years: number, seed: string): MonthlyClimate {
  // Quarter-hour ticks: the generator scales every rate by its tick, so the city's tick draws the same climate.
  // The browser engine bounds a run to 100,000 ticks, so each year is its own run from its own seed.
  const recorder = climateRecorder(900, 0);
  for (let year = 0; year < years; year++)
    run(amsterdamClimate, 900, 365 * 96, seed + "-" + year, sample => recorder.record(sample.variables));
  const climate = recorder.summary();
  assert.equal(climate.days, years * 365);
  return climate;
}

test("a simulated Amsterdam year reproduces KNMI's Schiphol normals within one year's spread", { timeout: 120_000 }, () => {
  assert.deepEqual(departures(simulate(1, "amsterdam-normals"), { k: 2, years: 1 }), []);
});

test("a simulated Amsterdam decade sits close to KNMI's Schiphol normals", { timeout: 300_000 }, () => {
  assert.deepEqual(departures(simulate(10, "amsterdam-decade"), { k: 2.5, years: 10 }), []);
});

test("the same seed draws the same weather and another seed draws other weather", () => {
  const draw = (seed: string) => {
    const out: Record<string, number>[] = [];
    run(amsterdamClimate, 300, 2000, seed, sample => out.push(sample.variables));
    return out;
  };
  const first = draw("same");
  assert.deepEqual(draw("same"), first);
  assert.notDeepEqual(draw("other"), first);
});

test("rain falls where the front's band and the shower cells are, and the centre reads the same as the field", () => {
  let banded = 0, showered = 0, compared = 0;
  run(amsterdamClimate, 300, 288 * 60, "where-it-falls", sample => {
    const reading = must(sampleWeather(sample.variables), "a weather reading");
    if (sample.tick % 7) return;
    const centre = weatherAt(reading, 0, 0);
    // The centre's derived rain and cloud are the field at the centre (variables round to six decimals).
    assert.ok(Math.abs(centre.rain - reading.rain) < 1e-4 && Math.abs(centre.cover - reading.cloud) < 1e-4, "tick " + sample.tick);
    compared++;
    const front = reading.front;
    if (front && front.rate > 0.5 && front.edge > 3 && front.edge < front.width - 3) {
      // Inside the band at the centre: dry well ahead of the leading edge, along the heading.
      const ahead = front.edge + front.width * 0.5 + 5, angle = front.heading * Math.PI / 180;
      const dry = weatherAt({ ...reading, cells: [], drizzle: 0 }, ahead * Math.sin(angle), -ahead * Math.cos(angle));
      assert.ok(weatherAt({ ...reading, cells: [], drizzle: 0 }, 0, 0).precip > 0 && dry.precip === 0);
      banded++;
    }
    for (const cell of reading.cells ?? []) {
      if (cell.rate < 1) continue;
      const near = weatherAt({ ...reading, front: undefined, drizzle: 0, cells: [cell] }, cell.x, cell.z);
      const far = weatherAt({ ...reading, front: undefined, drizzle: 0, cells: [cell] }, cell.x + cell.radius * 1.01, cell.z);
      assert.ok(near.precip > 0.9 * cell.rate && far.precip === 0);
      showered++;
    }
  }, 105);
  assert.ok(compared > 1000 && banded > 0 && showered > 0, `compared ${compared}, band ${banded}, cells ${showered}`);
});

test("a world opens under a clear sky, whatever its seed, and its weather turns later", () => {
  // Amsterdam opens at 07:00 on day 105 with 5 s ticks: its first minutes show the city, not a cloud deck over it.
  for (const seed of ["amsterdam", "berlin", "almagro", "first-look"]) {
    const opening: number[] = [];
    run(amsterdamClimate, 5, 120, seed, sample => opening.push(must(sampleWeather(sample.variables), "a reading").cloud), 105, 7);
    assert.ok(Math.max(...opening) <= 0.15, seed + " opens under cloud " + Math.max(...opening).toFixed(2));
  }
  let turned = false;
  run(amsterdamClimate, 300, 288 * 10, "first-look", sample => { turned ||= must(sampleWeather(sample.variables), "a reading").cloud > 0.6; }, 105, 7);
  assert.ok(turned, "clouds still come later");
});
