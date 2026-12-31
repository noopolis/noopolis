import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { renderScreenplay } from "./behavior-screenplay.ts";
import { observerTimeline } from "./observer-timeline.ts";

const agent = "shopper", place = "market";
const enter = { kind: "arrive", agent, place, spot: "produce", tick: 0 };
const walk = { kind: "spot", agent, place, spot: "on the way to dairy cold case", aisleTo: "dairy cold case", tick: 1, walkSec: 5 };
const reach = { kind: "spot", agent, place, spot: walk.aisleTo, tick: 6 };
const read = (events: Record<string, unknown>[], simSecondsPerTick = 1, durationSec = 17) =>
  buildBehaviorTrace({ worldEvents: [enter, ...events], simSecondsPerTick, durationSec });
const check = (...events: Record<string, unknown>[]) => auditBehavior(read(events)).checkout.aisleTrips.rows;

it("catches an early arrival even when the shopper waits to take the milk or never takes it", () => {
  const fast = { ...reach, tick: 2 };
  const pick = { agent, kind: "pick", place, tick: 12, item: "milk", section: reach.spot };
  const trace = read([walk, fast, pick]);
  const { aisleReach, aisleTrips } = auditBehavior(trace).checkout;
  expect(aisleReach.early).toBe(0);
  expect(aisleTrips.rows).toMatchObject([{ status: "early", elapsedSec: 1, announcedSec: 5, referenceSec: 5 }]);
  expect(check(walk, fast)).toMatchObject([{ status: "early" }]);
  expect(check({ ...walk, walkSec: 1 }, fast)).toMatchObject([{ status: "early", durationConflict: true }]);
  expect(observerTimeline(trace).pairs.some(p => p.label.includes("early aisle arrival"))).toBe(true);
});

it("pairs the first actual arrival only, including in a blind reading", () => {
  const trace = read([walk, { ...reach, agent: "other", tick: 4 }, reach, { ...reach, tick: 12 }]);
  expect(auditBehavior(trace).checkout.aisleTrips.rows).toMatchObject([{ status: "on time", elapsedSec: 5 }]);
  const text = renderScreenplay(trace, { observableOnly: true });
  expect(text).toContain("shopper starts walking to dairy cold case");
  expect(text.match(/shopper reaches dairy cold case/g)).toHaveLength(1);
  expect(text).not.toMatch(/walks to on the way/);
  expect(renderScreenplay(read([walk]), { observableOnly: true })).not.toContain("reaches dairy");
});

it("does not turn a cut, departure, or clock reset into a verified arrival", () => {
  expect(check(walk)).toMatchObject([{ status: "missing" }]);
  expect(auditBehavior(read([walk], 1, 6)).checkout.aisleTrips.rows).toMatchObject([{ status: "cut short" }]);
  expect(check(walk, { ...reach, tick: 9 })).toMatchObject([{ status: "late", elapsedSec: 8 }]);
  for (const interrupt of [{ ...enter, tick: 3 }, { ...reach, place: "elsewhere", tick: 3 }, { kind: "go", agent, place: "flat", tick: 2 }])
    expect(check(walk, interrupt, reach)).toMatchObject([{ status: "interrupted", arrivalSeq: null }]);
  for (const cut of [{ kind: "session", tick: 3 }, { ...reach, tick: 0 }])
    expect(check(walk, cut, reach)).toMatchObject([{ status: "cut short", arrivalSeq: null }]);
  expect(check(reach)).toEqual([]);
});

it("checks the first possible frame, and keeps missing origins distinct from missing timings", () => {
  const coarse = read([walk, { ...reach, tick: 3 }], 4);
  expect(auditBehavior(coarse).checkout.aisleTrips.rows).toMatchObject([{ status: "on time", elapsedSec: 8, frameSec: 8 }]);
  expect(check({ ...enter, spot: "" }, walk, reach)).toMatchObject([{ status: "on time", referenceSec: null, announcedSec: 5 }]);
  const unknown = buildBehaviorTrace({ worldEvents: [enter, walk, reach] });
  expect(auditBehavior(unknown).checkout.aisleTrips.rows).toMatchObject([{ status: "unknown" }]);
});

it("does not accuse the shopper of reaching through a cancellation or a session cut", () => {
  const reachForItem = { kind: "verb", verb: "take", agent, ok: true, tick: 4 };
  const physical = (cut: Record<string, unknown>) => auditBehavior(read([walk, cut, reachForItem])).review.indoorWalks.physical;
  expect(physical({ kind: "session", tick: 2 })).toEqual([]);
  expect(physical({ kind: "arrive", agent, place: "flat", tick: 2 })).toEqual([]);
  expect(physical({ kind: "encounter", agent, place, tick: 2 })).toMatchObject([{ kind: "take", ok: true, proven: true }]);
  expect(auditBehavior(read([walk, reach])).review.indoorWalks.physical).toEqual([]);
});

it("does not count a completed trip as an extra undated walk", () => {
  const summary = observerTimeline(read([walk, reach])).summary.indoorTravel;
  expect(summary).toMatchObject({ starts: 1, withoutDuration: 0 });
  const noClock = read([walk, { ...reach, tick: undefined }]);
  expect(auditBehavior(noClock).checkout.aisleTrips.rows).toMatchObject([{ status: "unknown" }]);
});
