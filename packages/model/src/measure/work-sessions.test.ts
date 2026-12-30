import { expect, it } from "vitest";
import { sessionWindows } from "./work-sessions.ts";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";

const start = { agent: "ada", place: "flat", room: "study", tick: 0, kind: "used", taskId: "a", thing: "book", action: "read", durationSec: 180, timing: "default" };
const done = { ...start, kind: "task_end", status: "completed", tick: 180 };
const more = { ...start, tick: 180, durationSec: 300, taskId: "b", timing: "choice" };
const check = (...worldEvents: Record<string, unknown>[]) => auditBehavior(buildBehaviorTrace({ worldEvents, durationSec: 400, simSecondsPerTick: 1 })).activity;

it("counts the period choices and the continuous span without extrapolating past the recording", () => {
  const observed = check(start, done, more);
  expect(observed.tasks).toHaveLength(2);
  expect(observed.workSessions).toMatchObject({ starts: 2, excluded: 0, joined: 1, sessions: [{
    earlier: 0, t: 400, observedSec: 400, status: "censored", declared: [180, 300], source: ["default", "choice"],
  }] });
  expect(check(start, done, more, { ...more, tick: 212, kind: "task_end", status: "interrupted" })
    .workSessions.sessions).toMatchObject([{ observedSec: 212, status: "interrupted" }]);
});

it("keeps gaps, interruptions, other people and changed objects separate", () => {
  for (const change of [{ tick: 181 }, { agent: "bob" }, { place: "office" }, { room: "hall" }, { thing: "sofa" },
    { toolId: "other" }, { materialId: "different" }, { zone: "back" }])
    expect(check(start, done, { ...more, ...change }).workSessions.joined).toBe(0);
  expect(check(start, done, { agent: "ada", tick: 180, kind: "spot", room: "hall", spot: "door" }, more)
    .workSessions.joined).toBe(0);
  expect(check(start, { ...done, status: "interrupted" }, more).workSessions.joined).toBe(0);
  expect(check(start, more, done).workSessions.joined).toBe(0);
  expect(check(start, { ...done, tick: 175 }, more).workSessions.excluded).toBe(1);
  expect(check(start, { ...more, tick: 181 }).workSessions.excluded).toBe(1);
  expect(check({ ...start, action: "boil water" }).workSessions.starts).toBe(0);
});

it("uses the same clock cutoff for a short stop and a long censored session", () => {
  const rows = [
    { observedSec: 5, windowSec: 180 }, { observedSec: 180, windowSec: 180 }, { observedSec: 180, windowSec: 181 },
    { observedSec: 15, windowSec: 601 }, { observedSec: 601, windowSec: 601 }, { observedSec: 900, windowSec: 901 },
  ];
  expect(sessionWindows(rows)).toEqual([
    { seconds: 180, eligible: 4, tooLate: 2, endedAt: 1, continued: 2 },
    { seconds: 600, eligible: 3, tooLate: 3, endedAt: 0, continued: 2 },
    { seconds: 900, eligible: 1, tooLate: 5, endedAt: 1, continued: 0 },
  ]);
});

it("counts decisions during actual work, separating signals, waiting, unrecorded sources and renewals", () => {
  const wake = (tick: number, source?: string) => ({ tick, agent: "ada", kind: "wake", text: "here",
    ...(source && { timing: { source, lateSec: 0, delaySec: 60 } }) });
  const { attention } = check(wake(0, "initial"), start, wake(50, "signal"), { ...wake(81), agent: "bea" },
    wake(100, "waiting"), done, wake(180, "signal"), more, wake(200), wake(240, "routine"), wake(400)).workSessions;
  expect(attention).toMatchObject({ prompted: 2, routine: 1, missingSource: 1, periods: [
    { recordedAtStart: true, longestSec: 80, timing: "default", wakes: [{ source: "signal" }, { source: "waiting" }] },
    { recordedAtStart: true, longestSec: 160, timing: "choice", wakes: [{ source: "unknown" }, { source: "routine" }] },
  ] });
  expect(check(start, wake(180), done, more).workSessions.attention).toMatchObject({
    prompted: 0, periods: [{ longestSec: 180, recordedAtStart: false }, { longestSec: 220 }],
  });
});
