import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, type BodySpan } from "./index.ts";

const frame: BodySpan = { agent: "p", begin: 0, end: 300, sleeping: false, place: "flat", room: "kitchen", activity: "", taskId: "" };
const tap = { agent: "p", tick: 0, kind: "verb", verb: "use", ok: true, params: { action: "drink" } };
const pause = { ...tap, verb: "wait", params: { for: "secret" } };
const timing = { source: "routine", delaySec: 240, lateSec: 1 };
function sample(commands: Record<string, unknown>[], next?: unknown, spans = [frame]) {
  const wake = { agent: "p", kind: "wake", place: "flat", tick: 0 };
  const trace = buildBehaviorTrace({ worldEvents: [wake, ...commands, { ...wake, tick: 241, timing: next }],
    simSecondsPerTick: 1, durationSec: 300 });
  trace.body = { frames: 300, spans };
  return trace;
}
const gaps = (t: ReturnType<typeof sample>) => auditBehavior(t).review.decisionPauses.intervals;

it("distinguishes a command followed by routine scheduling from a chosen wait before an event", () => {
  const t = sample([tap], timing);
  expect(gaps(t)).toMatchObject([{ ...timing, drink: true, waited: false, seconds: 241 }]);
  const other = sample([tap, pause], { source: "signal", lateSec: 2 });
  expect(gaps(other)).toMatchObject([{ waited: true, source: "signal", delaySec: null }]);
  expect(observerTimeline(other).pairs.some(r => r.label.includes("chose wait"))).toBe(true);
  expect(JSON.stringify(observerTimeline(other))).not.toContain("secret");
  expect(gaps(sample([tap]))[0]?.source).toBe("unknown");
  expect(gaps(sample([tap], { ...timing, lateSec: -1 }))[0]?.source).toBe("unknown");
});

it("excludes sleep, work, missing samples and intervening activity", () => {
  for (const mod of [{ sleeping: true }, { begin: 2 }, { end: 240 }, { activity: "walk" }, { taskId: "a" }, { place: "" }])
    expect(gaps(sample([tap], timing, [{ ...frame, ...mod }]))).toEqual([]);
  expect(gaps(sample([tap, { ...tap, tick: 125 }], timing))).toEqual([]);
  expect(gaps(sample([tap], timing, [{ ...frame, end: 241 }]))).toHaveLength(1);
});
