import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";

const place = "small-market", agent = "shopper";
const enter = { kind: "arrive", agent, place, spot: "produce", tick: 0 };
const move = { kind: "spot", agent, place, spot: "dairy cold case", tick: 4 };
const pick = { kind: "pick", agent, place, section: "dairy cold case", item: "milk", tick: 5 };
const walk = { ...move, spot: "walking to dairy cold case", aisleTo: move.spot };
const run = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1 });
const check = (...events: Record<string, unknown>[]) => auditBehavior(run(...events)).checkout.aisleReach;

it("finds a six metre transfer in one second before indoor tracking and accepts the full walk", () => {
  const a = check(enter, move, pick, { ...move, tick: 6 }, { ...pick, tick: 9 });
  expect(a).toMatchObject({ picks: 2, compared: 2, early: 1, rows: [
    { agent, earlier: 4, t: 5, metres: 6, expectedSec: 5, elapsedSec: 1, status: "early", tracked: false },
    { earlier: 4, t: 9, status: "elapsed" },
  ] });
  const link = observerTimeline(run(enter, move, pick)).pairs.find(p => p.label.includes("early shelf pickup"));
  expect(link).toMatchObject({ first: { clock: "00:00:04" }, last: { clock: "00:00:05" } });
  const arrival = { ...move, tick: 9 }, take = { ...pick, tick: 9 };
  expect(check(enter, walk, arrival, take).rows).toMatchObject([{ status: "elapsed", tracked: true, elapsedSec: 5 }]);
  expect(check(enter, walk, take, arrival).rows).toMatchObject([{ status: "in transit", tracked: true }]);
  expect(check(enter, walk, { ...move, tick: 5 }, pick).rows).toMatchObject([{ status: "early" }]);
});

it("keeps shoppers, rooms and sessions separate and leaves missing evidence open", () => {
  for (const cut of [
    { kind: "go", agent, place: "flat", tick: 4 },
    { kind: "session", tick: 4 },
    { ...move, spot: "outside" },
    { ...enter, tick: 4, place: "elsewhere" },
    { ...move, spot: "checkout" },
    { ...move, tick: 1 },
  ]) expect(check(enter, move, cut, pick)).toMatchObject({ picks: 1, compared: 0, early: 0 });
  expect(check({ ...enter, agent: "other" }, move, pick).compared).toBe(0);
  expect(check(enter, { ...move, place: "other" }, pick).compared).toBe(0);
  expect(check(enter, { ...move, agent: "other" }, pick).compared).toBe(0);
  expect(check(enter, move, { ...pick, kind: "verb", verb: "pick", ok: false }).picks).toBe(0);
  expect(check(enter, { ...move, spot: "dairy cold case" }, { ...pick, section: "other" }).compared).toBe(0);
});

it("does not round the drawing or silently assume a one second resolution", () => {
  const entrance = { ...enter, spot: "entrance" };
  const row = check(entrance, move, pick).rows[0];
  expect(row?.metres).toBeCloseTo(Math.sqrt(113));
  expect(row?.expectedSec).toBe(8);
  const coarse = buildBehaviorTrace({ worldEvents: [enter, move, pick], simSecondsPerTick: 60 });
  expect(auditBehavior(coarse).checkout.aisleReach).toMatchObject({ picks: 1, compared: 0, early: 0 });
  const unknown = buildBehaviorTrace({ worldEvents: [enter, move, pick] });
  expect(auditBehavior(unknown).checkout.aisleReach.compared).toBe(0);
});
