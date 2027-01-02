import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const base = { agent: "a", place: "flat", room: "bedroom", tick: 3 };
const walk = { ...base, kind: "spot", spot: "bedroom", durationSec: 10 };
const up = { ...base, tick: 28, kind: "used", thing: "bed", action: "get up", durationSec: 15 };
const rest = { ...up, tick: 15, action: "lie down" };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 60 });
const marks = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).actions.bedRises;

test("a completed command after a walk or another rise is worth inspecting, a refused request is not a rise", () => {
  const t = trace(walk, { ...up, kind: "verb", ok: false }, up, up);
  const audit = auditBehavior(t).actions.bedRises;
  expect(audit.summary).toEqual({ total: 2, afterRest: 0, afterWalk: 1, alreadyUp: 1, unknown: 0 });
  expect(audit.rows).toMatchObject([{ first: 1, next: 3, earlier: 3, t: 28 }, { first: 3, next: 4, earlier: 28, t: 28 }]);
  expect(observerTimeline(t).summary.continuity.bedRises).toEqual(audit.summary);
});

test("a wake, restored seat or lie down survives unrelated activity and actions by other people", () => {
  for (const event of [rest, { ...base, kind: "wake-up" }, { ...base, kind: "spot", onBed: true }]) {
    const audit = marks(walk, event, { ...walk, agent: "b" }, { ...up, thing: "pencils", action: "draw" }, up);
    expect(audit.rows).toMatchObject([{ evidence: "rest", first: 2 }]);
  }
  expect(marks(rest, { ...walk, tick: 15, room: "open room" }, up).summary.afterWalk).toBe(1);
});

test("a missing prefix, a plain initial bedroom, a new session or a discontinuity cannot establish posture", () => {
  for (const events of [[], [{ ...base, kind: "spot" }], [rest, { kind: "session" }], [walk, { ...base, kind: "arrive" }],
    [walk, { ...base, kind: "go" }], [{ ...rest, place: "another" }], [{ ...rest, agent: "b" }]]) {
    expect(marks(...events, up).summary.unknown).toBe(1);
  }
});
