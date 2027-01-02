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

it("counts an acknowledged companion wait once and does not invent movement or expose the reason", () => {
  const wait = { agent: "p", kind: "wait", tick: 0, for: "@secret" };
  const go = { ...tap, verb: "go", params: { to: "with @secret" } };
  const t = sample([wait, go], { ...timing, source: "waiting" });
  expect(t.action).toMatchObject([{ requestedVerb: "go", verb: "wait", reason: "@secret" }]);
  expect(auditBehavior(t).review.waitClocks.waits).toBe(1);
  expect(gaps(t)).toMatchObject([{ last: "wait", waited: true }]);
  expect(JSON.stringify(observerTimeline(t))).not.toContain("@secret");
  for (const events of [[go], [wait, { ...go, ok: false }], [{ ...wait, agent: "other" }, go],
    [wait, { ...go, tick: 1 }], [wait, { ...pause }, go]])
    expect(sample(events).action.at(-1)?.verb).toBe("go");
});

it("keeps the checkout schedule separate from room contention and rejects malformed delays", () => {
  const cause = { source: "checkout", delaySec: 17, lateSec: 224 };
  expect(gaps(sample([pause], cause))).toMatchObject([{ ...cause, seconds: 241 }]);
  for (const delaySec of [undefined, Infinity, -1, "17"]) {
    expect(gaps(sample([pause], { ...cause, delaySec }))[0]?.source).toBe("unknown");
  }
});

it("requires a recorded nonnegative delay for the return after conversation", () => {
  const cause = { source: "pause", delaySec: 19, lateSec: 222 };
  expect(gaps(sample([pause], cause))).toMatchObject([{ ...cause, seconds: 241 }]);
  expect(gaps(sample([pause], { ...cause, delaySec: -1 }))[0]?.source).toBe("unknown");
});
