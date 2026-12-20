// The newsroom follows the timeline and keeps what it issued: a replay shows only what was issued by the tick it shows,
// a reload, a project switch and a return to live bring the same issued reports back with their source readings, and a
// run that starts over shows none of the old ones. Each case replays real Berlin days at Berlin's 5-second ticks.
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { liveSky } from "../shared/index.ts";
import { ForecastPanel } from "./ForecastPanel.tsx";
import { ForecastLog, skyNote, type LogMoment } from "./forecast-log.ts";
import { loadLog, projectLog, saveLog } from "./forecast-log-store.ts";
import { forecastDay, isWait } from "./forecast-products.ts";
import { DOY, FIVE_SECONDS, report, run, skyAt, START } from "./forecast-replay-test-support.ts";

const berlin = registryWorld("society/scene-clank-and-slop");
const fast = { tick: FIVE_SECONDS, project: berlin } as const;
/** The tick whose frame shows a clock minute of a run day, at 5-second ticks from 09:15. */
const tickAt = (day: number, minute: number): number => Math.round((day * 1440 + minute - START) / FIVE_SECONDS);
const at = (day: number, minute: number): LogMoment => ({ day, minute, tick: tickAt(day, minute) });
const news = (log: ForecastLog): string =>
  renderToStaticMarkup(createElement(ForecastPanel, { start: "news", project: berlin, log, close() {}, settings() {}, leave() {} })).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const ingest = (log: ForecastLog, tick: number): void => {
  const minute = START + tick * FIVE_SECONDS, day = Math.floor(minute / 1440), { weather, light } = skyAt(day, minute % 1440);
  log.ingest(skyNote(liveSky(berlin.id, tick, START, FIVE_SECONDS, weather, light)) ?? assert.fail("note"));
};

test("a 10:58 replay neither shows nor offers the 11:00 report, 11:02 does, and live shows it again", () => {
  const { log } = run([[1, 760]], fast);
  const issue = log.day(1).bulletin ?? assert.fail("day 2 issues its bulletin");
  assert.equal(issue.tick, tickAt(1, 660));
  const early = log.asOf(at(1, 658)), late = log.asOf(at(1, 662));
  assert.equal(early.day(1).bulletin, undefined);
  const before = forecastDay(berlin, early, DOY);
  assert.ok(isWait(before) || before.day !== 1, "at 10:58 the office still reports the day before");
  assert.doesNotMatch(news(early), /Schedule on City TV|Schedule in a building chat/);
  assert.equal(report(forecastDay(berlin, late, DOY)).issue.modern?.id, issue.id);
  assert.match(news(late), /Schedule on City TV/);
  assert.equal(report(forecastDay(berlin, log.asOf(undefined), DOY)).issue.modern?.id, issue.id);
  assert.equal(log.asOf(at(1, 800)), log, "a shown tick at or past now is live");
});

test("a reload brings back each issued report with its source readings, and the run resuming a little earlier issues it again the same", () => {
  const { log } = run([[1, 760]], fast);
  const restored = new ForecastLog(loadLog(saveLog(log.state)));
  assert.deepEqual(restored.day(1), log.day(1), "readings, sunrise and both issues come back whole, calm air included");
  assert.deepEqual(forecastDay(berlin, restored, DOY), forecastDay(berlin, log, DOY));
  // The checkpoint resumes before the issue's frame: the run plays it again and issues the same report.
  const resume = tickAt(1, 655);
  for (let tick = resume; tick <= tickAt(1, 760); tick++) ingest(restored, tick);
  assert.deepEqual(restored.day(1).bulletin, log.day(1).bulletin);
  assert.equal(loadLog("not a log").now, null);
});

test("switching project and back keeps each project's log", () => {
  const a = projectLog("forecast-switch-a"), b = projectLog("forecast-switch-b");
  ingest(a, 0);
  assert.notEqual(a, b);
  assert.equal(projectLog("forecast-switch-a"), a);
  assert.equal(projectLog("forecast-switch-a").size, 1);
});

test("a run that starts over shows none of the old reports", () => {
  const { log } = run([[1, 760]], fast);
  assert.ok(log.day(1).bulletin);
  ingest(log, 0);
  assert.equal(log.day(1).bulletin, undefined);
  assert.equal(log.day(1).readings.length, 0);
  assert.deepEqual([log.now?.tick, log.first?.tick, log.size], [0, 0, 1]);
  assert.ok(isWait(forecastDay(berlin, log, DOY)));
  assert.doesNotMatch(news(log), /Schedule on City TV/);
});

test("a page with no saved log that opens on an evening checkpoint says so instead of inventing a report", () => {
  const log = new ForecastLog();
  for (let tick = tickAt(1, 18 * 60); tick <= tickAt(1, 18 * 60 + 30); tick++) ingest(log, tick);
  const day = report(forecastDay(berlin, log, DOY));
  assert.equal(day.modern, null);
  assert.match(day.why.modern ?? "", /^The run began at 18:00, after 11:00\./);
});
