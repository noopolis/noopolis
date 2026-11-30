import assert from "node:assert/strict";
import { test } from "vitest";
import { changeText, kpiTrend, recordKpis, recordTimeline, sparkPath, windowText, type KpiFrame, type KpiSample, type TimelinePoint } from "./world-kpis.ts";

const frame = (tick: number, minute: number, moving: number, loop = 0): KpiFrame => ({
  tick, loop, localMinute: minute,
  agents: Array.from({ length: 10 }, (_, i) => ({ id: "a" + i, moving: i < moving })),
});

test("trends report the real change over the elapsed window, up to an hour, across midnight", () => {
  const history: KpiSample[] = [];
  recordKpis(history, frame(0, 1420, 2));
  assert.equal(kpiTrend(history, "moving"), null, "no trend before a few minutes have passed");
  recordKpis(history, frame(1, 1430, 4));
  recordKpis(history, frame(2, 0, 6)); // midnight: 20 minutes after the start
  assert.deepEqual(kpiTrend(history, "moving"), { change: 4, minutes: 20 });
  assert.equal(changeText(kpiTrend(history, "moving")), "+4");
  assert.equal(changeText(kpiTrend(history, "staying")), "−4");
  assert.equal(windowText(kpiTrend(history, "moving")), "Change over the last 20 min");
  for (let tick = 3; tick < 20; tick++) recordKpis(history, frame(tick, (tick - 2) * 10, 6));
  assert.equal(changeText(kpiTrend(history, "moving")), "±0", "an hour later the window only holds the steady part");
  assert.equal(windowText(kpiTrend(history, "moving")), "Change over the last hour");
});

test("a restart or a new loop begins a fresh trend", () => {
  const history: KpiSample[] = [];
  recordKpis(history, frame(0, 480, 0));
  recordKpis(history, frame(6, 510, 6));
  assert.deepEqual(kpiTrend(history, "moving"), { change: 6, minutes: 30 });
  recordKpis(history, frame(0, 480, 0));
  assert.equal(history.length, 1);
  recordKpis(history, frame(6, 510, 3));
  recordKpis(history, frame(6, 510, 3, 1));
  assert.equal(history.length, 1);
});

test("the timeline keeps one point per simulated minute for the whole run and restarts with it", () => {
  const history: KpiSample[] = [], timeline: TimelinePoint[] = [];
  const samples: [number, number, number][] = [[0, 480, 0], [1, 480, 2], [2, 490, 4], [3, 500, 8]];
  for (const [tick, minute, moving] of samples)
    recordTimeline(timeline, recordKpis(history, frame(tick, minute, moving)));
  assert.deepEqual(timeline.map(p => [p.elapsed, p.values.moving]), [[0, 2], [10, 4], [20, 8]]);
  const { line, max } = sparkPath(timeline, "moving", 200, 44);
  assert.equal(max, 8);
  assert.match(line, /^M0\.0 /);
  recordTimeline(timeline, recordKpis(history, frame(0, 480, 1)));
  assert.equal(timeline.length, 1);
});
