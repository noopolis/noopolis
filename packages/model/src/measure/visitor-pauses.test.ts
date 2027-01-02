import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline, type BehaviorTrace } from "./index.ts";
import { visitorPauses } from "./visitor-pauses.ts";

const location = { place: "home", agent: "visitor", spot: "doorway", room: "living room" };
const claim = { ...location, kind: "verb", tick: 5, ok: true, verb: "say" };
const wake = { ...location, kind: "wake", tick: 5, text: "private" };
const next = { ...wake, tick: 246, timing: { source: "routine", delaySec: 240, lateSec: 1 } };
const later = { ...claim, tick: 246, verb: "leave" };
function trace(...events: Record<string, unknown>[]): BehaviorTrace {
  const t = buildBehaviorTrace({ durationSec: 300, simSecondsPerTick: 1, worldEvents: [
    { ...location, kind: "arrive", tick: 0 }, wake, { ...location, tick: 5, kind: "say", text: "Thanks." }, ...events,
  ] });
  t.households = [{ home: "home", members: ["host"], children: [] }];
  t.body = { frames: 300, spans: [{ ...location, begin: 0, end: 300, activity: "", sleeping: false, taskId: "" }] };
  return t;
}

it("reports elapsed time to a genuine decision by a visitor, separately from the scheduler delay", () => {
  const t = trace(claim, next, later);
  expect(visitorPauses(t)).toMatchObject({ observed: 1, long: 1, rows: [{ clock: "00:00:05", next: "00:04:06",
    departure: true, seconds: 241, source: "routine", delaySec: 240, lateSec: 1 }] });
  expect(visitorPauses(trace(claim, { ...next, timing: { ...next.timing, source: "visitor" } })).rows[0]?.source).toBe("visitor");
  const out = observerTimeline(t);
  expect(out.pairs.find(p => p.label.includes("spoke at the door"))?.last.index).toBe(4);
  expect(JSON.stringify(out)).not.toContain("private");
  expect(visitorPauses(trace(claim))).toMatchObject({ cutoff: 1, observed: 0, long: 0,
    rows: [{ seconds: 295, status: "cutoff", next: null, departure: false }] });
});

it("separates early motion, expressed waiting, unknown actions and missing evidence", () => {
  for (const [verb, status] of [["wait", "wait"], ["go", "move"], ["leave", "move"]]) {
    expect(visitorPauses(trace(claim, { ...claim, verb }, next))).toMatchObject({ observed: 0, rows: [{ status }] });
  }
  for (const t of [trace(next), trace(claim, { ...claim, tick: 71 }, next), { ...trace(claim, next), body: { frames: 0, spans: [] } }])
    expect(visitorPauses(t).rows[0]?.status).toBe("unverified");
  expect(visitorPauses(trace(claim, { ...claim, verb: "go", ok: false }, next)).observed).toBe(1);
  for (const members of [[], ["visitor"], ["host", "visitor"]])
    expect(visitorPauses({ ...trace(claim, next), households: [{ home: "home", members, children: [] }] }).rows).toEqual([]);
  expect(visitorPauses({ ...trace(claim, next), households: [] }).rows).toEqual([]);
});
