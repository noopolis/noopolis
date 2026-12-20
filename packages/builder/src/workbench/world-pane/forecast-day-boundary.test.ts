// A run that starts at 09:15, as Berlin's newsroom does, played through the next day's dusk on the production path:
// each 15-minute tick's sky goes through the live sky helper the playback uses (start minute plus ticks, then the
// clock's day and minute), the log's event parser and the log, and the office reads it at each clock checkpoint.
// The weather is real: KNMI Schiphol hourly readings of 31 October (day 1) and 1 November 2025 (day 2), held at
// each hour's value until the next, with Schiphol's real daylight.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { amsterdamOffset, dayOf, modernForecast, RUN_WIND_FULL_SCALE, sunTimes, type RunWeather, type WeatherObservation } from "@noopolis/model";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { liveSky } from "../shared/index.ts";
import { ForecastLog, skyNote } from "./forecast-log.ts";
import { calibration, forecastDay, isWait, type ForecastDay, type ForecastWait } from "./forecast-products.ts";

const csv = readFileSync(new URL("../../../../model/src/forecast/knmi-240-2025.csv", import.meta.url), "utf8").trim().split("\n").slice(1);
const readingsOf = (day: number): WeatherObservation[] => csv.map((line) => line.split(",")).filter((c) => Number(c[0]) === day).map((c) => ({
  day, minute: Number(c[1]), cloud: Number(c[2]) / 8, from: c[3] ? Number(c[3]) : Number.NaN, wind: Number(c[4]) / 10,
  humidity: Number(c[5]) / 100, temperature: Number(c[6]) / 10, precip: Number(c[7]) / 10,
}));
const days = [dayOf(2025, 10, 31), dayOf(2025, 11, 1)] as const;
const real = days.map(readingsOf);
const START = 9 * 60 + 15, TICK = 15, DOY = days[0] - dayOf(2025, 1, 1);

// The sky a run would carry at one clock moment: the latest real hour, the night held at the evening's last.
function skyAt(day: number, minute: number): { weather: RunWeather; light: number } {
  const today = real[day] ?? [], before = today.filter((r) => r.minute <= minute).at(-1) ?? real[day - 1]?.at(-1) ?? today[0];
  if (!before) throw Error("no reading");
  const date = day === 0 ? days[0] : days[1];
  const sun = sunTimes(date, 52.3, 4.77), offset = amsterdamOffset(date) * 60;
  const light = sun && minute >= sun.rise + offset && minute < sun.set + offset ? 0.9 : 0.05;
  return { light, weather: { cloud: before.cloud, wind: before.wind / RUN_WIND_FULL_SCALE, rain: 1 - Math.exp(-before.precip / 2.5), precip: before.precip,
    direction: Number.isNaN(before.from) ? 0 : (before.from + 180) % 360, humidity: before.humidity, temperature: before.temperature } };
}

// Plays the run tick by tick and stops at each checkpoint, given as day and minute, to read the office.
function play(checkpoints: [number, number][]): (ForecastDay | ForecastWait)[] {
  const project = registryWorld("society/amsterdam"), log = new ForecastLog(), seen: (ForecastDay | ForecastWait)[] = [];
  let next = 0;
  for (let tick = 0; next < checkpoints.length; tick++) {
    const at = START + tick * TICK, day = Math.floor(at / 1440), minute = at % 1440;
    const { weather, light } = skyAt(day, minute);
    log.ingest(skyNote(liveSky(project.id, tick, START, TICK, weather, light)) ?? assert.fail("a live sky event the log reads"));
    const [d, m] = checkpoints[next] ?? [0, 0];
    if (day > d || (day === d && minute >= m)) {
      seen.push(forecastDay(project, log, DOY));
      next++;
    }
  }
  return seen;
}

test("a 09:15 start: day 1 says why it has no reports, day 2 issues at 11:00 and closes at dusk on real rain", () => {
  const [before, ...rest] = play([[0, 645], [0, 660], [0, 720], [0, 1140], [1, 645], [1, 660], [1, 720], [1, 1140]]);
  assert.ok(before && isWait(before) && /first bulletin is issued at 11:00/.test(before.wait), "nothing before the first 11:00");
  const [issue, noon, dusk1, lastNight, issue2, noon2, dusk2] = rest.map((state) => isWait(state) ? assert.fail(state.wait) : state);
  assert.equal(issue?.when, "Today");
  assert.equal(issue?.modern, null);
  assert.equal(issue?.why.modern, "The run began at 09:15, after the 07:45 reading it needs. Tomorrow's report is the first.");
  assert.equal(noon?.why.ancient, "The run began at 09:15 in daylight, after sunrise. Tomorrow's call is the first.");
  assert.ok(dusk1?.closed, "day 1 closes at its dusk with nothing to judge");
  assert.equal(lastNight?.when, "Yesterday", "before 11:00 on day 2 the office still reports day 1");
  assert.equal(lastNight?.modern, null);
  assert.equal(issue2?.when, "Today");
  assert.equal(issue2?.date, "1 Nov");
  assert.deepEqual(issue2?.modern?.chances.map((c) => Math.round(c.chance * 100)), [62, 52, 48, 43, 40, 42], "the same bulletin as on the hourly record");
  assert.deepEqual(issue2?.modern?.chances, modernForecast(real[1] ?? [], DOY + 1).chances);
  assert.equal(issue2?.ancient, null, "the ancient call waits for noon");
  assert.equal(noon2?.ancient?.call, "likely");
  assert.equal(noon2?.rainAt, 675, "the 11:00 to 12:00 hour was wet, so the first quarter after the issue is");
  assert.equal(noon2?.closed, false);
  assert.ok(dusk2?.closed);
  assert.equal(dusk2?.verdict?.sentence, "Both reports fit this day. One day cannot validate a probability.");
});

test("the office names Schiphol as its calibration and claims no accuracy elsewhere", () => {
  const amsterdam = calibration(registryWorld("society/amsterdam")), berlin = calibration(registryWorld("society/scene-clank-and-slop"));
  assert.equal(amsterdam.local, true);
  assert.match(amsterdam.limit, /KNMI Schiphol hourly records, 2011 to 2022/);
  assert.equal(berlin.local, false);
  assert.equal(berlin.short, "Schiphol records · Not checked for Berlin");
  assert.equal(berlin.limit, "Fitted on KNMI Schiphol hourly records, 2011 to 2022. No accuracy is claimed for Berlin: it was measured at Schiphol only.");
});
