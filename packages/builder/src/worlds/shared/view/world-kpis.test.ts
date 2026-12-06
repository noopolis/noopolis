import assert from "node:assert/strict";
import { test } from "vitest";
import { changeText, crowdCaption, frameKpis, kpiTrend, recordKpis, recordTimeline, sparkPath, windowText, type KpiFrame, type KpiSample, type TimelinePoint } from "./world-kpis.ts";
import { crowdCounts } from "../../contract/live-frame.ts";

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

test("crowd counts stay separate from named agent KPIs and report total, moving and riding", () => {
  const sample: KpiFrame = {
    tick: 120,
    loop: 0,
    localMinute: 487,
    agents: [
      { id: "anouk", moving: true },
      { id: "bram", moving: false },
      { id: "day-workers-planner.1", moving: true, stage: "riding", vehicleId: "tram-2" },
      { id: "day-workers-planner.2", moving: true },
    ],
    crowd: { at: { "dam-square": 427, "home-1": 1000 }, travelling: 573 },
    vehicles: [
      { id: "tram-2", mode: "tram", passengers: ["day-workers-planner.1", "students-planner.7"], riderCount: 41 },
    ],
  };
  assert.deepEqual(frameKpis(sample), { moving: 1, staying: 1, vehicles: 1 });
  const counts = crowdCounts(sample);
  assert.deepEqual(counts, { total: 2000, moving: 573, riding: 41 });
  assert.equal(crowdCaption(counts), "Crowd 2,000 · 573 on the move · 41 riding");
  assert.equal(crowdCaption({ total: 5000, moving: 640, riding: 85, groups: 92 }), "Crowd 5,000 · 640 on the move · 85 riding · 92 groups");
  assert.equal(crowdCaption({ total: 5000, moving: 14, riding: 0, groups: 1 }), "Crowd 5,000 · 14 on the move · 0 riding · 1 group");
  assert.equal(crowdCaption(null), "");
});

test("crowd counts include driving total when traffic flow profiles are present", () => {
  const sample: KpiFrame = {
    tick: 120,
    loop: 0,
    localMinute: 487,
    agents: [],
    crowd: { at: { "dam-square": 400 }, travelling: 100, byProfile: { walk: 82, car: 12, van: 4, taxi: 2 } },
    flows: { byProfile: { walk: 82, car: 12, van: 4, taxi: 2, tram: 6 }, byCorridor: {} },
  };
  const counts = crowdCounts(sample);
  assert.deepEqual(counts, { total: 500, moving: 100, riding: 0, driving: 18 });
  assert.equal(crowdCaption(counts), "Crowd 500 · 100 on the move · 0 riding · 18 driving");
});
