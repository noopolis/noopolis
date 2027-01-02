import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const atHome = { kind: "arrive", tick: 0, agent: "a", place: "flat" };
const wish = { ...atHome, tick: 1, kind: "go", place: "market", requested: true };
const ask = { kind: "trip-request", agent: "a", mode: "go", tick: 5, actId: "mind-a-1", to: "market" };
const reply = { kind: "trip-result", agent: "a", actId: ask.actId, tick: 6, accepted: true };
const trace = (...rows: Record<string, unknown>[]) =>
  buildBehaviorTrace({ worldEvents: [atHome, ...rows], simSecondsPerTick: 1, durationSec: 20 });

test("walks start on world confirmation, not during a hold, and arrival stays separate", () => {
  const t = trace(wish, ask, reply, { ...atHome, tick: 12, place: "market" });
  expect(t.state.filter(s => s.kind === "go")).toMatchObject([{ t: 6, from: "flat", place: "market" }]);
  expect(t.state.filter(s => s.kind === "arrive").map(s => s.t)).toEqual([0, 12]);
  expect(trace(wish).state.some(s => s.kind === "go")).toBe(false);
  expect(trace({ ...wish, requested: undefined }).state.some(s => s.kind === "go")).toBe(true);
  const status = auditBehavior(t).actions.trips;
  expect(status.summary).toMatchObject({ submitted: 1, accepted: 1, rejected: 0, unknown: 0 });
  expect(observerTimeline(t).summary.continuity.trips).toEqual(status.summary);
});

test("deny once, keep earlier movement intact and require a unique matching result", () => {
  const second = { ...ask, actId: "mind-a-2", to: "shop", tick: 7, replan: true };
  const denied = { ...reply, actId: second.actId, tick: 8, accepted: false, code: "already_travelling" };
  const t = trace(wish, ask, reply, second, denied);
  expect(t.state.filter(s => s.kind === "go").map(s => s.place)).toEqual(["market"]);
  expect(auditBehavior(t).actions.trips.summary).toMatchObject({ submitted: 2, accepted: 1, rejected: 1, rejectedRedirects: 1, unknown: 0 });
  expect(observerTimeline(t).pairs.some(p => p.label.includes("trip refused"))).toBe(true);
  for (const events of [[ask], [ask, reply, reply], [ask, { ...reply, agent: "b" }], [ask, { ...reply, tick: 4 }],
    [ask, { ...reply, accepted: "true" }], [ask, { kind: "session" }, reply], [ask, ask, reply]]) {
    const sample = trace(wish, ...events);
    expect(sample.state.some(s => s.kind === "go")).toBe(false);
    expect(auditBehavior(sample).actions.trips.summary.unknown).toBeGreaterThan(0);
  }
  const boarded = trace({ ...ask, mode: "board", line: "north" }, reply);
  expect(boarded.state.some(s => s.kind === "go")).toBe(false);
  expect(auditBehavior(boarded).actions.trips.summary.accepted).toBe(1);
});
