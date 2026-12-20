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
import { bulletinLine, calibration, forecastDay, isWait, type ForecastDay, type ForecastWait } from "./forecast-products.ts";

const csv = readFileSync(new URL("../../../../model/src/forecast/knmi-240-2025.csv", import.meta.url), "utf8").trim().split("\n").slice(1);
const readingsOf = (day: number): WeatherObservation[] => csv.map((line) => line.split(",")).filter((c) => Number(c[0]) === day).map((c) => ({
  day, minute: Number(c[1]), cloud: Number(c[2]) / 8, from: c[3] ? Number(c[3]) : Number.NaN, wind: Number(c[4]) / 10,
  humidity: Number(c[5]) / 100, temperature: Number(c[6]) / 10, precip: Number(c[7]) / 10,
}));
const days = [dayOf(2025, 10, 31), dayOf(2025, 11, 1)] as const;
const real = days.map(readingsOf);
const START = 9 * 60 + 15, DOY = days[0] - dayOf(2025, 1, 1);
/** The playback's tick lengths: 15 minutes (compact) and 5 seconds, Berlin's own, as 300x plays it. */
const QUARTER = 15, FIVE_SECONDS = 1 / 12;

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

interface Playback {
  tick?: number;
  /** Which ticks reach the page: all by default; fewer when frames are skipped. */
  delivered?: (tick: number) => boolean;
  /** Changes the sky the run would carry, to show what the office must never read. */
  tamper?: (day: number, minute: number, weather: RunWeather) => RunWeather;
}

// Plays the run tick by tick and stops at each checkpoint, given as day and minute, to read the office.
function play(checkpoints: [number, number][], { tick: length = QUARTER, delivered = () => true, tamper = (_d, _m, w) => w }: Playback = {}): (ForecastDay | ForecastWait)[] {
  const project = registryWorld("society/amsterdam"), log = new ForecastLog(), seen: (ForecastDay | ForecastWait)[] = [];
  let next = 0;
  for (let tick = 0; next < checkpoints.length; tick++) {
    const at = START + tick * length, day = Math.floor(at / 1440), minute = at % 1440;
    const [d, m] = checkpoints[next] ?? [0, 0];
    if (!delivered(tick)) continue;
    const { weather, light } = skyAt(day, minute);
    log.ingest(skyNote(liveSky(project.id, tick, START, length, tamper(day, minute, weather), light)) ?? assert.fail("a live sky event the log reads"));
    // The page reads the office after a frame it was sent.
    if (day > d || (day === d && minute >= m)) {
      seen.push(forecastDay(project, log, DOY));
      next++;
    }
  }
  return seen;
}
const report = (state: ForecastDay | ForecastWait | undefined): ForecastDay => !state || isWait(state) ? assert.fail(state?.wait ?? "no report") : state;
const hourly = modernForecast(real[1] ?? [], DOY + 1).chances;

test("a 09:15 start: day 1 says why it has no reports, day 2 issues at 11:00 and closes at dusk on real rain", () => {
  const [before, ...rest] = play([[0, 645], [0, 660], [0, 720], [0, 1140], [1, 645], [1, 660], [1, 720], [1, 1140]]);
  assert.ok(before && isWait(before) && /first bulletin is issued at 11:00/.test(before.wait), "nothing before the first 11:00");
  const [issue, noon, dusk1, lastNight, issue2, noon2, dusk2] = rest.map((state) => isWait(state) ? assert.fail(state.wait) : state);
  assert.equal(issue?.when, "Today");
  assert.equal(issue?.modern, null);
  assert.equal(issue && bulletinLine(issue), "No bulletin", "an empty bulletin is never shown as issued");
  assert.equal(issue?.why.modern, "The run began at 09:15, after the 07:45 reading it needs. Tomorrow's report is the first.");
  assert.equal(noon?.why.ancient, "The run began at 09:15 in daylight, after sunrise. Tomorrow's call is the first.");
  assert.ok(dusk1?.closed, "day 1 closes at its dusk with nothing to judge");
  assert.equal(lastNight?.when, "Yesterday", "before 11:00 on day 2 the office still reports day 1");
  assert.equal(lastNight?.modern, null);
  assert.equal(issue2?.when, "Today");
  assert.equal(issue2?.date, "1 Nov");
  assert.deepEqual(issue2?.modern?.chances.map((c) => Math.round(c.chance * 100)), [62, 52, 48, 43, 40, 42], "the same bulletin as on the hourly record");
  assert.deepEqual(issue2?.modern?.chances, hourly);
  assert.equal(issue2 && bulletinLine(issue2), "Issued 11:00");
  assert.equal(issue2?.ancient, null, "the ancient call waits for noon");
  assert.equal(noon2?.ancient?.call, "likely");
  assert.equal(noon2?.rainAt, 675, "the 11:00 to 12:00 hour was wet, so the first quarter after the issue is");
  assert.equal(noon2?.closed, false);
  assert.ok(dusk2?.closed);
  assert.equal(dusk2?.verdict?.sentence, "Both reports fit this day. One day cannot validate a probability.");
});

test("5-second playback reads the frames at 07:45:00, 10:45:00, sunrise and 12:00:00 themselves", () => {
  const [issue, noon] = play([[1, 660], [1, 720]], { tick: FIVE_SECONDS }).map(report);
  assert.equal(issue?.modern?.readAt, 645, "the 10:45:00 frame");
  assert.equal(issue?.modern?.earlierAt, 465, "the 07:45:00 frame");
  assert.deepEqual(issue?.observed.modern, { earlier: 465, now: 645 }, "the documented inputs, not the frame before them");
  assert.deepEqual(issue?.modern?.chances, hourly);
  assert.equal(noon?.observed.noon, 720);
  assert.equal(noon?.observed.sunrise, noon?.sunrise, "the reading taken at the light's crossing");
});

test("skipped frames read the latest frame at or before each mark and show its real time", () => {
  const [issue] = play([[1, 660]], { tick: FIVE_SECONDS, delivered: (tick) => tick % 7 === 0 }).map(report);
  const at = issue?.observed.modern ?? assert.fail(issue?.why.modern ?? "no inputs");
  assert.ok(at.now <= 645 && at.now > 644, `10:45 read at ${at.now}`);
  assert.ok(at.earlier <= 465 && at.earlier > 464, `07:45 read at ${at.earlier}`);
  assert.deepEqual(issue?.modern?.chances, hourly);
});

test("nothing after 10:45 reaches the bulletin, whatever the sky does next", () => {
  const storm = (day: number, minute: number, w: RunWeather): RunWeather => day === 1 && minute > 645 ? { ...w, cloud: 1, humidity: 1, rain: 1, precip: 20 } : w;
  const [plain] = play([[1, 660]], { tick: FIVE_SECONDS }).map(report), [stormy] = play([[1, 660]], { tick: FIVE_SECONDS, tamper: storm }).map(report);
  assert.deepEqual(stormy?.modern, plain?.modern);
});

test("a jump over 10:45 leaves the bulletin missing and names the last reading it had", () => {
  const jump = (tick: number): boolean => { const at = (START + tick * FIVE_SECONDS) - 1440; return at < 10 * 60 + 25 || at > 11 * 60 + 5; };
  const [issue] = play([[1, 666]], { tick: FIVE_SECONDS, delivered: jump }).map(report);
  assert.equal(issue?.modern, null);
  assert.equal(bulletinLine(issue ?? assert.fail("no report")), "No bulletin");
  assert.match(issue.why.modern ?? "", /^No reading in the quarter before 10:45: the last was at 10:24:55\./);
});

test("the office names Schiphol as its calibration and claims no accuracy elsewhere", () => {
  const amsterdam = calibration(registryWorld("society/amsterdam")), berlin = calibration(registryWorld("society/scene-clank-and-slop"));
  assert.equal(amsterdam.local, true);
  assert.match(amsterdam.limit, /KNMI Schiphol hourly records, 2011 to 2022/);
  assert.equal(berlin.local, false);
  assert.equal(berlin.short, "Schiphol records · Not checked for Berlin");
  assert.equal(berlin.limit, "Fitted on KNMI Schiphol hourly records, 2011 to 2022. No accuracy is claimed for Berlin: it was measured at Schiphol only.");
});
