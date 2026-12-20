// The office issues each report once, on the frame that reaches its hour, from what it had then, and records that
// frame's time. Missing inputs leave a named gap, never an error, a late report or a credit. Each case replays the real
// days of forecast-replay-test-support.ts at Berlin's 5-second ticks with one input taken away.
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import type { RunWeather } from "@noopolis/model";
import { ForecastPanel, type ForecastPage } from "./ForecastPanel.tsx";
import { skyNote, type ForecastLog } from "./forecast-log.ts";
import { bulletinLine, forecastDay } from "./forecast-products.ts";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { DOY, FIVE_SECONDS, play, report, run, skyAt, START } from "./forecast-replay-test-support.ts";

const fast = { tick: FIVE_SECONDS } as const;
const berlin = registryWorld("society/scene-clank-and-slop");
const onDay2 = (from: number, to: number) => (day: number, minute: number): boolean => day === 1 && minute > from && minute < to;
/** A frame filter that drops day 2's frames between two clock minutes, exclusive. */
const dropping = (from: number, to: number) => (tick: number): boolean => {
  const at = START + tick * FIVE_SECONDS;
  return !onDay2(from, to)(Math.floor(at / 1440), at % 1440);
};
const text = (start: ForecastPage, log: ForecastLog, project: Parameters<typeof ForecastPanel>[0]["project"]): string =>
  renderToStaticMarkup(createElement(ForecastPanel, { start, project, log, close() {}, settings() {}, leave() {} })).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

test("daylight lost from 05:50 to 13:15 gives no sunrise, so no noon call, and the 13:15 frame changes nothing", () => {
  const dark = onDay2(350, 795), lit = (day: number, minute: number): boolean => !dark(day, minute);
  const [noon, afternoon] = play([[1, 720], [1, 800]], { ...fast, lit }).map(report);
  assert.equal(noon?.ancient, null);
  assert.equal(noon?.why.ancient, "No sunrise was seen before noon in this run's light, so there is no morning reading.");
  assert.equal(afternoon?.ancient, null, "a later light reading never backdates the noon call");
  assert.equal(afternoon?.observed.sunrise, undefined);
  const calm = (day: number, minute: number, w: RunWeather): RunWeather => day === 1 && minute >= 795 && minute < 796 ? { ...w, wind: 0, cloud: 1 } : w;
  assert.deepEqual(play([[1, 800]], { ...fast, lit, tamper: calm }).map(report)[0]?.why, afternoon?.why);
});

test("a 10:45 frame without humidity leaves the bulletin missing and says which reading", () => {
  const dry = (day: number, minute: number, w: RunWeather): RunWeather => {
    if (day !== 1 || Math.abs(minute - 645) > 1e-6) return w;
    return { cloud: w.cloud, wind: w.wind, direction: w.direction, rain: w.rain, precip: w.precip, temperature: w.temperature };
  };
  const [issue] = play([[1, 660]], { ...fast, tamper: dry }).map(report);
  assert.equal(issue?.modern, null);
  assert.equal(issue?.why.modern, "The 10:45 reading has no humidity, so there is no bulletin.");
  assert.equal(issue && bulletinLine(issue), "No bulletin");
});

test("a missing bulletin is never credited: the verdict names it and judges only the call", () => {
  const dryAfternoon = (day: number, minute: number, w: RunWeather): RunWeather => day === 1 && minute > 660 ? { ...w, precip: 0, rain: 0 } : w;
  const [dusk] = play([[1, 1140]], { ...fast, delivered: dropping(630, 645 + 1e-6), tamper: dryAfternoon }).map(report);
  assert.equal(dusk?.modern, null);
  assert.equal(dusk?.ancient?.call, "likely");
  assert.equal(dusk?.verdict?.modernBrier, null);
  assert.equal(dusk?.verdict?.sentence, "There was no bulletin; the ancient call missed. One day cannot validate a probability.");
});

test("a skipped issue frame issues at the next frame and every page shows that time", () => {
  const issueGap = dropping(659.9, 665), noonGap = dropping(719.92, 725), skip = (tick: number): boolean => issueGap(tick) && noonGap(tick);
  const { log, project, seen } = run([[1, 666], [1, 726]], { ...fast, delivered: skip, project: berlin });
  const [issue, noon] = seen.map(report);
  assert.equal(issue?.issued.modern, 665);
  assert.equal(issue && bulletinLine(issue), "Issued 11:05");
  assert.deepEqual(issue?.observed.modern, { earlier: 465, now: 645 }, "the inputs stay those of 07:45 and 10:45");
  assert.equal(noon?.issued.ancient, 725);
  assert.ok(Math.abs((noon?.observed.noon ?? 0) - (720 - FIVE_SECONDS)) < 1e-9, "noon is read on the last frame before it");
  const news = text("news", log, project), announcer = text("announcer", log, project), comparison = text("comparison", log, project);
  assert.match(news, /11:05 Weather office/);
  assert.match(news, /12:05 Town announcer/);
  assert.match(announcer, /Town announcer · 12:05 · Ancient method/);
  assert.match(comparison, /Wind &amp; sky · 12:05/);
  assert.match(comparison, /Readings · 11:05/);
  assert.doesNotMatch(news + announcer + comparison, /11:59/);
});

test("a jump past 11:00 by more than a quarter issues nothing, and the newsroom airs nothing", () => {
  const { log, project, seen } = run([[1, 700]], { ...fast, delivered: dropping(650, 700), project: berlin });
  const [late] = seen.map(report);
  assert.equal(late?.modern, null);
  assert.equal(late?.why.modern, "The clock jumped from before 11:00 to 11:40, so no bulletin was issued.");
  assert.match(text("news", log, project), /No bulletin yet/);
  assert.match(text("forecast", log, project), /There is no bulletin to air yet/);
});

test("an issued report keeps what it had: later frames with a morning clock in other weather leave it as issued", () => {
  const { log, project, seen } = run([[1, 760]], fast);
  const [before] = seen.map(report);
  let tick = (log.now?.tick ?? 0) + 1;
  for (let minute = 600; minute <= 650; minute += FIVE_SECONDS) {
    const { weather, light } = skyAt(1, minute);
    log.ingest(skyNote({ projectId: project.id, tick: tick++, moment: { day: 1, minute }, weather: { ...weather, cloud: 1, humidity: 1, precip: 20, rain: 1 }, light }) ?? assert.fail("note"));
  }
  const after = report(forecastDay(project, log, DOY));
  assert.deepEqual(after?.modern, before?.modern);
  assert.deepEqual(after?.ancient, before?.ancient);
});
