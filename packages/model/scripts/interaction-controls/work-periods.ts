// Turn a single closed ARAS label into adjacent simulator decisions.
// Preserve the length of that label and vary only the decision boundaries.
import assert from "node:assert/strict";
import { buildBehaviorTrace } from "../../src/measure/behavior-trace.ts";
import { activityEvidence } from "../../src/measure/activity-evidence.ts";
import { sessionWindows, workSessions } from "../../src/measure/work-sessions.ts";

export function checkPeriods(durations: readonly number[], action: "read" | "watch") {
  const slice = action === "read" ? 180 : 240;
  const thing = action === "read" ? "book" : "tv";
  let split = 0, starts = 0, recovered = 0, gaps = 0, changes = 0;
  for (const seconds of durations) {
    const periods = Array.from({ length: Math.ceil(seconds / slice) }, (_, i) => ({
      taskId: String(i), agent: "a", place: "test", action, thing, tick: i * slice, durationSec: Math.min(slice, seconds - i * slice),
    }));
    function project(mode: "unchanged" | "gap" | "different") {
      const worldEvents = periods.flatMap((p, i) => {
        const tick = p.tick + (mode === "gap" && i > 0 ? 1 : 0);
        const common = { ...p, room: mode === "different" && i > 0 ? "another" : "test" };
        return [{ ...common, tick, kind: "used" }, { ...common, tick: tick + p.durationSec, kind: "task_end", status: "completed" }];
      });
      const t = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: seconds + 2, worldEvents });
      return workSessions(t, activityEvidence(t));
    }
    const result = project("unchanged");
    assert.equal(result.excluded, 0);
    assert.equal(result.starts, periods.length);
    assert.equal(result.sessions.length, 1);
    assert.equal(result.sessions[0]?.observedSec, seconds);
    assert.equal(result.sessions[0]?.status, "completed");
    recovered++;
    starts += result.starts;
    if (periods.length > 1) {
      split++;
      assert.equal(project("gap").sessions.length, 2);
      gaps++;
      assert.equal(project("different").sessions.length, 2);
      changes++;
    }
  }
  return { sliceSec: slice, split, starts, recovered, gaps, changes };
}

// Include starts near the end of a day only for the horizons that
// day can still answer. Never treat midnight as a voluntary stop.
export function followPeriods(days: readonly Uint8Array[], code: number) {
  const rows = [];
  for (const day of days) {
    for (let i = 1; i < day.length; i++) {
      if (day[i] !== code || day[i - 1] === code) continue;
      const first = i;
      while (day[i + 1] === code) i++;
      rows.push({ observedSec: i + 1 - first, windowSec: day.length - first });
    }
  }
  return sessionWindows(rows);
}
