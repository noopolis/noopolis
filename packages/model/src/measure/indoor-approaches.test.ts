import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import type { BodySpan } from "./behavior-types.ts";

const at = (tick: number, kind: string, data: Record<string, unknown> = {}) =>
  ({ tick, kind, place: "home", room: "kitchen", agent: "a", ...data });
const body = (agent: string, begin: number, end: number, activity = "", room = "kitchen"): BodySpan =>
  ({ agent, begin, end, activity, room, place: "home", sleeping: false, taskId: "" });
const move = at(2, "spot", { spot: "kitchen", durationSec: 10 });
const offer = at(5, "hand", { agent: "b", item: "tea", to: "a", transferId: "tea" });
const take = at(12, "take", { item: "tea", from: "b", transferId: "tea" });
const record = (spans: BodySpan[], events: Record<string, unknown>[], durationSec = 60) => ({
  ...buildBehaviorTrace({ durationSec, simSecondsPerTick: 1, worldEvents: [at(0, "arrive"), ...events],
    body: { frames: durationSec, spans } }), households: [{ home: "home", members: ["a", "b"], children: [] }],
});
const spans = [body("a", 0, 2, "", "hall"), body("b", 0, 60), body("a", 2, 60)];

it("separates the destination frame from arrival and a passive offer from an early pickup", () => {
  const trace = record(spans, [move, offer, take]);
  const audit = auditBehavior(trace), walks = audit.review.indoorWalks;
  expect(walks.approaches[0]).toMatchObject({ t: 2, due: 12, until: 12, before: { room: "hall" },
    atDue: { room: "kitchen" }, windows: [{ t: 2, until: 12 }] });
  expect(walks.offers).toMatchObject([{ agent: "b", to: "a", remainingSec: 7, pickupRelativeSec: 0, frame: true }]);
  expect(walks.physical).toEqual([]);
  expect(audit.review.householdPairs[0]).toMatchObject({ seconds: { sameRoom: 58, differentRooms: 2 },
    sameRoom: { approaching: 10, neitherShown: 48 }, longestTogether: { seconds: 58, approachSec: 10 },
    longestNoActivity: { earlier: 12, seconds: 48 } });
  const view = observerTimeline(trace, audit);
  expect(view.minutes[0]?.actors[0]).toMatchObject({ observed: 60, busy: 0, walking: 0, approaching: 10 });
  expect(view.pairs.some(p => p.label.includes("taken at timer end"))).toBe(true);
  expect(JSON.stringify(view.minutes)).toContain("destination shown during indoor travel");
  const early = auditBehavior(record(spans, [move, offer, { ...take, tick: 11 }]));
  expect(early.review.indoorWalks.offers[0]?.pickupRelativeSec).toBe(-1);
  expect(early.embodiment.errors.map(e => e.summary).join()).toContain("take after 9s");
});

it("preserves event order and counts each second once across two approaches and a minute boundary", () => {
  const events = [{ ...offer, tick: 58 }, { ...move, tick: 58 }, { ...move, tick: 60, agent: "b" }];
  const trace = record([body("a", 0, 72), body("b", 0, 72)], events, 72);
  const audit = auditBehavior(trace);
  expect(audit.review.indoorWalks.offers).toEqual([]);
  expect(audit.review.householdPairs[0]).toMatchObject({ approach: { firstOnly: 2, secondOnly: 2, both: 8 },
    sameRoom: { approaching: 12, neitherShown: 60 } });
  expect(observerTimeline(trace, audit).minutes.map(m => m.actors.map(a => a.approaching))).toEqual([[2, 0], [8, 10]]);
  expect(auditBehavior(record([], [move, { ...offer, tick: 2 }])).review.indoorWalks.offers)
    .toMatchObject([{ frame: false, pickupRelativeSec: null }]);
  expect(auditBehavior(record([], [move, { ...offer, tick: 12 }])).review.indoorWalks.offers).toEqual([]);
});

it("clips at a change of plan, a recording boundary or a hole, preserving measured work", () => {
  const trace = record([body("a", 2, 3, "read"), body("a", 3, 5), body("a", 6, 15), body("b", 0, 15)],
    [move, at(9, "spot", { spot: "kitchen", durationSec: 9 })], 15);
  const audit = auditBehavior(trace);
  expect(audit.review.indoorWalks.approaches).toMatchObject([{ until: 9, atDue: null }, { until: 15, atDue: null }]);
  expect(observerTimeline(trace, audit).minutes[0]?.actors[0]).toMatchObject({ observed: 12, busy: 1, approaching: 11 });
  expect(audit.review.householdPairs[0]).toMatchObject({ seconds: { sameRoom: 12, missing: 3 },
    sameRoom: { oneActive: 1, approaching: 11, neitherShown: 0 } });
  for (const b of [{ ...body("a", 2, 60), zone: "desk" }, body("a", 2, 60, "", "hall")]) {
    expect(auditBehavior(record([b], [move])).review.indoorWalks.approaches[0]?.windows).toEqual([]);
  }
});

const leaving = at(2, "task_end", { status: "interrupted", action: "read", prop: "book", taskId: "chapter", reason: "moved or went to sleep" });
const prompt = (tick: number) => at(tick, "wake", { text: "Here." });
const arrival = (...extra: Record<string, unknown>[]) =>
  auditBehavior(record(spans, [prompt(1), move, leaving, ...extra])).review.indoorWalks.decisions[0];

it("keeps a call on approach separate from the first decision in reach and includes the 30th second", () => {
  expect(arrival(prompt(11))).toMatchObject({ interrupted: "read book", during: 1, fullWindow: true, outcome: "no prompt" });
  expect(arrival(prompt(11), prompt(12))).toMatchObject({ during: 1, outcome: "prompt", afterSec: 0 });
  expect(arrival(prompt(42))).toMatchObject({ outcome: "prompt", afterSec: 30 });
  expect(arrival(prompt(43))).toMatchObject({ outcome: "no prompt", afterSec: null });
  const summary = observerTimeline(record(spans, [prompt(1), move, leaving, prompt(4)])).summary.continuity;
  expect(summary.arrivals).toEqual({ total: 1, observed: 1, afterWork: 1, noPrompt: 1, noPromptAfterWork: 1 });
});

it("keeps competing decisions, incomplete recording, and unknown earlier coverage separate", () => {
  const wait = at(7, "verb", { verb: "wait", ok: true });
  expect(arrival(wait)?.outcome).toBe("no prompt");
  expect(arrival({ ...wait, params: { for: "08:30" } })?.outcome).toBe("wait");
  expect(arrival({ ...wait, tick: 12 })?.outcome).toBe("wait");
  expect(arrival(at(16, "go"))?.outcome).toBe("change");
  expect(arrival(at(13, "used", { action: "pour cup", thing: "kettle", taskId: "tea", durationSec: 2 }))?.outcome).toBe("activity");
  expect(arrival(prompt(16), at(16, "go"))?.outcome).toBe("prompt");
  const result = (duration: number, ...rows: Record<string, unknown>[]) =>
    auditBehavior(record(spans, rows, duration)).review.indoorWalks.decisions[0];
  expect(result(42, prompt(1), move, leaving, prompt(42))).toMatchObject({ fullWindow: false, outcome: "cut short" });
  expect(result(43, prompt(1), move, leaving)).toMatchObject({ fullWindow: true, outcome: "no prompt" });
  expect(result(43, move, leaving)).toMatchObject({ recorded: false, outcome: "unknown" });
  expect(result(43, prompt(1), leaving, move)?.interrupted).toBeNull();
});
