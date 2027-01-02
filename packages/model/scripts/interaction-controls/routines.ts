// ARAS. The meal (4, 6, 8), shower (14) and brushing (21) labels use the pinned dictionaries.
// Test one anonymous resident-day at a time. The labels are self-reports. They
// give boundaries of recorded episodes, not the reason for a return.
import assert from "node:assert/strict";
import { buildBehaviorTrace } from "../../src/measure/behavior-trace.ts";
import { recentRoutines } from "../../src/measure/task-repetition.ts";

function segment(activity: string, begin: number, end: number, id: number) {
  const props = { action: activity, thing: "fixture", agent: "a", taskId: "t" + id, room: "room", place: "test" };
  return [{ ...props, kind: "used", tick: begin, durationSec: end - begin },
    { ...props, kind: "task_end", tick: end, status: "completed" }] as const;
}

function controls(activity: string, duration: number) {
  const [start, stop] = segment(activity, 1, 1 + duration, 1);
  for (const mode of ["soon", "edge", "late", "other", "interrupted", "resumed"] as const) {
    const gap = mode === "edge" ? 1200 : mode === "late" ? 1201 : 60;
    const tick = stop.tick + gap;
    const events = [start, mode === "interrupted" ? { ...stop, status: "interrupted" } : stop,
      { ...start, tick, taskId: "t2", agent: mode === "other" ? "b" : "a", ...(mode === "resumed" && { resumedFrom: start.taskId }) }];
    const result = recentRoutines(buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: 1, durationSec: tick + 30 }));
    assert.equal(result.length, mode === "interrupted" ? 0 : 1);
    assert.equal(result[0]?.next?.afterSec, mode === "soon" || mode === "edge" ? gap : undefined);
  }
}

export function checkRoutines(days: readonly Uint8Array[]) {
  return ([["brush teeth", 21], ["take shower", 14], ["eat", 4]] as const).map(([activity, code]) => {
    const durations: number[] = [], gaps: number[] = [];
    let windows = 0, boundary = 0;
    for (const source of days) {
      const data = activity === "eat" ? source.map(x => x === 6 || x === 8 ? 4 : x) : source;
      const intervals = [];
      for (let t = 0; t < data.length; t++) {
        if (data[t] !== code) continue;
        const start = t;
        while (data[t] === code) t++;
        if (start === 0 || t === data.length) boundary++;
        if (start === 0) continue;
        // A right-censored episode can be the next start for an earlier
        // complete interval even though it cannot supply a duration.
        if (t === data.length) { intervals.push({ start, end: t }); continue; }
        durations.push(t - start);
        intervals.push({ start, end: t });
        controls(activity, t - start);
      }
      const result = recentRoutines(buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: data.length,
        worldEvents: [{ kind: "arrive", tick: 0, agent: "a", place: "test" },
          ...intervals.flatMap(({ start, end }, i) => {
            const pair = segment(activity, start, end, i);
            return end === data.length ? [pair[0]] : [...pair];
          })] }));
      assert.equal(result.length, intervals.filter(x => x.end < data.length).length);
      for (const row of result) {
        assert.equal(row.completeWindow, row.t + 1200 < data.length);
        if (!row.completeWindow) continue;
        // Count directly from the original labels, independently of reconstructed tasks.
        const gap = data.subarray(row.t, row.t + 1201).indexOf(code);
        if (gap >= 0) gaps.push(gap);
        assert.equal(row.next?.afterSec ?? -1, gap);
        windows++;
      }
    }
    durations.sort((a, b) => a - b);
    return { activity, closed: durations.length, boundary, windows, returns: gaps.length,
      within5min: gaps.filter(x => x <= 300).length, controls: durations.length * 6,
      quartilesSec: [1, 2, 3].map(i => durations[Math.ceil(durations.length * i / 4) - 1] ?? null) };
  });
}
