import { expect, test } from "vitest";
import { auditBehavior, bodyRecorder, buildBehaviorTrace, observerTimeline } from "./index.ts";

type Row = Record<string, unknown>;
const ask = (agent: string, peer: string, tick = 1) => ({
  tick, agent, kind: "trip-request", actId: agent + tick, mode: "go", to: "shop", with: [peer],
});
const accepted = (agent: string, tick = 2) => ({
  tick, agent, kind: "trip-result", actId: agent + (tick - 1), accepted: true,
});
const a = ask("a", "b"), b = ask("b", "a");
const mutual = [a, b, accepted("a"), accepted("b")];
const walking = (id: string, x: number, y = 0) => ({ id, from: "home", to: "shop", at: [x, y, 0] });
const frame = (tick: number, agents: Row[] = [walking("a", 0), walking("b", 1)]) =>
  ({ tick, agents, metersPerWorldUnit: 2.4 });
function observe(events: Row[], frames?: Row[]) {
  const recorder = bodyRecorder({ events, step: 5 });
  for (const row of frames ?? []) recorder.ingest(row);
  const trace = buildBehaviorTrace({ worldEvents: events, durationSec: 60, simSecondsPerTick: 5, ...(frames && { body: recorder.record }) });
  const audit = auditBehavior(trace).actions.walkingPairs;
  const timeline = observerTimeline(trace);
  expect(timeline.summary.continuity.walkingPairs).toEqual(audit.summary);
  expect(timeline.pairs.filter(p => p.label.includes("outside encounter range"))).toHaveLength(audit.rows.filter(r => r.outside).length);
  return audit;
}

test("a reciprocal departure can spend most of its walk outside encounter range", () => {
  const sample = observe(mutual, [frame(1), frame(2), frame(3, [walking("a", 0), walking("b", 3)]),
    frame(4, [walking("a", 0), walking("b", 0, 2)]), frame(5, [{ id: "a", place: "shop" }, walking("b", 0)])]);
  expect(sample.summary).toMatchObject({ named: 2, confirmed: 2, pairs: 1, overlap: 3, measured: 3, outside: 2, unknown: 0 });
  expect(sample.rows).toMatchObject([{ agent: "a", peer: "b", first: 1, next: 2, firstTick: 2, lastTick: 4,
    outside: 2, minM: 2.4, maxM: 7.2, firstOutsideTick: 3, longestOutsideFrames: 2 }]);
});

test("a common destination, one name, or an ambiguous result never establishes a pair", () => {
  const control = observe([a, { ...b, with: [] }, accepted("a"), accepted("b")], [frame(2)]);
  expect(control.summary).toMatchObject({ named: 1, confirmed: 1, pairs: 0 });
  for (const events of [
    [a, b, accepted("a"), { ...accepted("b"), accepted: false }],
    [...mutual, accepted("a")], [a, b, accepted("b")],
    [a, { ...b, to: "park" }, accepted("a"), accepted("b")],
    [a, accepted("a"), { kind: "session" }, b, accepted("b")],
    [a, { ...b, with: ["b", "c"] }, accepted("a"), accepted("b")],
  ]) expect(observe(events, [frame(2)]).rows).toEqual([]);
  expect(observe(mutual).summary).toMatchObject({ confirmed: 2, pairs: 0 });
});

test("a later join starts on the second receipt and gaps break runs of separation", () => {
  const apart = [walking("a", 0), walking("b", 9)];
  const sample = observe([a, accepted("a"), ask("b", "a", 3), accepted("b", 4)],
    [frame(2), frame(3), frame(4, apart), frame(6, apart),
      frame(7, [walking("a", 0), { id: "b", to: "shop" }]), frame(8, apart), frame(9, [walking("a", 0)])]);
  expect(sample.rows).toMatchObject([{ firstTick: 4, overlap: 4, measured: 3, outside: 3, longestOutsideFrames: 1 }]);
  expect(sample.summary).toMatchObject({ unknown: 1 });
});

test("a refusal preserves the current walk, an accepted change or arrival ends it", () => {
  const redirect = { ...ask("a", "b", 3), replan: true, to: "park", with: [] };
  const frames = [frame(2), frame(3), frame(4), frame(5)];
  for (const acceptedTrip of [true, false]) {
    const events = [...mutual, redirect, { ...accepted("a", 4), accepted: acceptedTrip }];
    expect(observe(events, frames).summary.overlap).toBe(acceptedTrip ? 2 : 4);
  }
  const ended = frame(3, [{ id: "b", place: "shop" }, walking("a", 0)]);
  expect(observe(mutual, [frame(2), ended, frame(4)]).summary.overlap).toBe(1);
});

test("the member in the middle cannot supply a missing reciprocal choice", () => {
  const events = [a, { ...b, with: ["c", "a", "a", "b"] }, ask("c", "b"), accepted("c"), accepted("a"), accepted("b")];
  const sample = observe(events, [frame(2, [walking("b", 0), walking("a", 3), walking("c", 0)])]);
  expect(sample.rows.map(r => r.agent + r.peer).sort()).toEqual(["ab", "bc"]);
  expect(sample.summary).toMatchObject({ named: 3, confirmed: 3, pairs: 2, outside: 1 });
});

test("missing measurements, a ride, or two simultaneous routes cannot create an in-range sample", () => {
  for (const at of [undefined, [0, NaN, 0], [0], [1e308, 0, 0]]) {
    const report = observe(mutual, [frame(2, [walking("a", 0), { id: "b", to: "shop", at }])]);
    expect(report.summary).toMatchObject({ measured: 0, unknown: 1, outside: 0 });
  }
  for (const extra of [{ vehicleId: "car" }, { service: "bus" }, { sleeping: true }, { to: "park" }]) {
    expect(observe(mutual, [frame(2, [walking("a", 0), { ...walking("b", 1), ...extra }])]).rows).toEqual([]);
  }
  const double = [...mutual, { ...a, actId: "other" }, { ...accepted("a"), actId: "other" }];
  expect(observe(double, [frame(2)]).rows).toEqual([]);
});
