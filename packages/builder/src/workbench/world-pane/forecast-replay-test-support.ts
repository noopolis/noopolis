// Replays two real days through the weather office on the production path, for the forecast tests: each tick's sky
// goes through the live sky helper the playback uses (start minute plus ticks, then the clock's day and minute), the
// log's event parser and the log, and the office is read at clock checkpoints. The weather is real: KNMI Schiphol
// hourly readings of 31 October (day 1) and 1 November 2025 (day 2), held at each hour's value until the next, with
// Schiphol's real daylight. A run starts at 09:15, as Berlin's newsroom does.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { amsterdamOffset, dayOf, modernForecast, RUN_WIND_FULL_SCALE, sunTimes, type RunWeather, type Society, type WeatherObservation } from "@noopolis/model";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { liveSky } from "../shared/index.ts";
import { ForecastLog, skyNote } from "./forecast-log.ts";
import { forecastDay, isWait, type ForecastDay, type ForecastWait } from "./forecast-products.ts";

const csv = readFileSync(new URL("../../../../model/src/forecast/knmi-240-2025.csv", import.meta.url), "utf8").trim().split("\n").slice(1);
const readingsOf = (day: number): WeatherObservation[] => csv.map((line) => line.split(",")).filter((c) => Number(c[0]) === day).map((c) => ({
  day, minute: Number(c[1]), cloud: Number(c[2]) / 8, from: c[3] ? Number(c[3]) : Number.NaN, wind: Number(c[4]) / 10,
  humidity: Number(c[5]) / 100, temperature: Number(c[6]) / 10, precip: Number(c[7]) / 10,
}));
export const days = [dayOf(2025, 10, 31), dayOf(2025, 11, 1)] as const;
export const real = days.map(readingsOf);
export const START = 9 * 60 + 15, DOY = days[0] - dayOf(2025, 1, 1);
/** The playback's tick lengths: 15 minutes (compact) and 5 seconds, Berlin's own, as 300x plays it. */
export const QUARTER = 15, FIVE_SECONDS = 1 / 12;

// The sky a run would carry at one clock moment: the latest real hour, the night held at the evening's last.
export function skyAt(day: number, minute: number): { weather: RunWeather; light: number } {
  const today = real[day] ?? [], before = today.filter((r) => r.minute <= minute).at(-1) ?? real[day - 1]?.at(-1) ?? today[0];
  if (!before) throw Error("no reading");
  const date = day === 0 ? days[0] : days[1];
  const sun = sunTimes(date, 52.3, 4.77), offset = amsterdamOffset(date) * 60;
  const light = sun && minute >= sun.rise + offset && minute < sun.set + offset ? 0.9 : 0.05;
  return { light, weather: { cloud: before.cloud, wind: before.wind / RUN_WIND_FULL_SCALE, rain: 1 - Math.exp(-before.precip / 2.5), precip: before.precip,
    direction: Number.isNaN(before.from) ? 0 : (before.from + 180) % 360, humidity: before.humidity, temperature: before.temperature } };
}

export interface Playback {
  tick?: number;
  /** Which ticks reach the page: all by default; fewer when frames are skipped. */
  delivered?: (tick: number) => boolean;
  /** Changes the sky the run would carry, to show what the office must never read. */
  tamper?: (day: number, minute: number, weather: RunWeather) => RunWeather;
  /** Whether a tick's frame carries its daylight level: all by default. */
  lit?: (day: number, minute: number) => boolean;
  /** The project the office belongs to: Amsterdam by default. */
  project?: Society;
}

// Plays the run tick by tick and stops at each checkpoint, given as day and minute, to read the office.
export function run(checkpoints: [number, number][], { tick: length = QUARTER, delivered = () => true, tamper = (_d, _m, w) => w, lit = () => true,
  project = registryWorld("society/amsterdam") }: Playback = {}): { log: ForecastLog; project: Society; seen: (ForecastDay | ForecastWait)[] } {
  const log = new ForecastLog(), seen: (ForecastDay | ForecastWait)[] = [];
  let next = 0;
  for (let tick = 0; next < checkpoints.length; tick++) {
    const at = START + tick * length, day = Math.floor(at / 1440), minute = at % 1440;
    const [d, m] = checkpoints[next] ?? [0, 0];
    if (!delivered(tick)) continue;
    const { weather, light } = skyAt(day, minute);
    log.ingest(skyNote(liveSky(project.id, tick, START, length, tamper(day, minute, weather), lit(day, minute) ? light : undefined)) ?? assert.fail("a live sky event the log reads"));
    // The page reads the office after a frame it was sent.
    if (day > d || (day === d && minute >= m)) {
      seen.push(forecastDay(project, log, DOY));
      next++;
    }
  }
  return { log, project, seen };
}

/** The office's reports at each checkpoint of one playback. */
export const play = (checkpoints: [number, number][], options?: Playback): (ForecastDay | ForecastWait)[] => run(checkpoints, options).seen;
export const report = (state: ForecastDay | ForecastWait | undefined): ForecastDay => !state || isWait(state) ? assert.fail(state?.wait ?? "no report") : state;
export const hourly = modernForecast(real[1] ?? [], DOY + 1).chances;
