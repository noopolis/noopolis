import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "./index.ts";

it("retains quiet minutes, partial tails and missing frames across midnight without revealing hidden context", () => {
  const t = buildBehaviorTrace({ worldEvents: [
    { tick: 0, minute: 1439, agent: "p", kind: "arrive", place: "home" },
    { tick: 1, agent: "p", kind: "wake", text: "secret recall", heardLines: [] },
    { tick: 1, agent: "p", kind: "verb", verb: "wait", ok: true, params: { for: "secret wait" } },
    { tick: 1, agent: "p", kind: "decided", text: "secret decision", outcome: "wait" },
    { tick: 12, agent: "p", kind: "say", text: "Morning, love", place: "home", room: "kitchen" },
  ], simSecondsPerTick: 5, durationSec: 125 });
  const actor = { agent: "p", place: "home", room: "kitchen", activity: "make tea kettle", sleeping: false, taskId: "a" };
  t.body = { frames: 24, spans: [
    { ...actor, begin: 0, end: 13 }, { ...actor, begin: 14, end: 24, activity: "walking", taskId: "" },
    { ...actor, begin: 24, end: 25, sleeping: true, activity: "", taskId: "" },
  ] };
  const timeline = observerTimeline(t);
  expect(timeline.cast).toEqual(["p"]);
  expect(timeline.minutes.map(m => m.clock)).toEqual(["23:59:00", "00:00:00", "00:01:00"]);
  expect(timeline.minutes[0]?.actors[0]).toMatchObject({ observed: 60, waits: 1, busy: 60, walking: 0, lines: 0 });
  expect(timeline.minutes[1]?.actors[0]).toMatchObject({ observed: 55, busy: 5, walking: 50, lines: 1, words: 2 });
  expect(timeline.minutes[2]).toMatchObject({ seconds: 5, actors: [{ observed: 5, asleep: 5, busy: 0 }] });
  expect(JSON.stringify(timeline)).not.toContain("secret");
  expect(timeline.minutes[1]?.events.map(e => e.text).join(" ")).toContain("Morning, love");
});

it("counts speakers even if there is no body data", () => {
  const t = buildBehaviorTrace({ durationSec: 180, worldEvents: [{ kind: "say", tick: 0, agent: "p", text: "Hello p2" }] });
  const report = observerTimeline(t);
  expect(report.minutes).toHaveLength(3);
  expect(report.minutes[0]?.events[0]?.participants).toEqual(["p"]);
  expect(report.minutes[0]?.actors[0]).toMatchObject({ lines: 1, observed: 0 });
});
