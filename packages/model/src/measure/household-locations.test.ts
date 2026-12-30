import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, type BehaviorTrace, type BodySpan } from "./index.ts";

const at = { place: "flat", spot: "doorway", room: "living room", tick: 1, agent: "a" };
const say = { ...at, kind: "say", line: "a", text: "Here." };
const hand = { ...at, kind: "hand", item: "milk", to: "b", transferId: "offered" };
const drop = { ...at, kind: "leave-item", item: "milk" };
const move = { ...at, kind: "spot", spot: "bathroom", room: "bathroom" };
const span = (room: string, begin = 0, end = 3, agent = "a"): BodySpan =>
  ({ place: "flat", agent, room, begin, end, activity: "", sleeping: false, taskId: "" });
function trace(spans: BodySpan[], ...events: Record<string, unknown>[]): BehaviorTrace {
  const t = buildBehaviorTrace({ durationSec: 3, simSecondsPerTick: 1, worldEvents: [
    { ...at, tick: 0, kind: "arrive" }, ...events,
  ] });
  return { ...t, households: [{ home: "flat", members: ["a"], children: [] }], body: { frames: 3, spans } };
}
const evidence = (t: BehaviorTrace) => auditBehavior(t).embodiment;

it("never awards room coverage based solely on the building, clock or filename", () => {
  const t = trace([span("")], say, drop);
  expect(evidence(t)).toMatchObject({ errors: [], locations: {
    speech: { total: 1, unknown: 1, current: 0 }, transfers: { total: 1, unknown: 1, current: 0 } } });
  expect(evidence({ ...t, households: [] }).locations.speech.total).toBe(0);
  expect(evidence(trace([span("kitchen")], say, drop)).locations).toMatchObject({
    speech: { current: 1, currentDifferent: 1 }, transfers: { current: 1, currentDifferent: 1 } });
  expect(evidence(trace([span("living room")], say, drop)).locations.review).toEqual([]);
});

it("retains the previous room as context when a move follows, never as a proven contradiction", () => {
  const spans = [span("kitchen", 0, 1), span("bathroom", 1)];
  const t = trace(spans, say, drop, move);
  expect(evidence(t)).toMatchObject({ errors: [], locations: {
    speech: { earlier: 1, earlierDifferent: 1 }, transfers: { earlier: 1, earlierDifferent: 1 } } });
  expect(observerTimeline(t).pairs.some(p => p.label.includes("previous frame") && p.first.clock === "00:00:00")).toBe(true);
  expect(evidence(trace([span("kitchen", 0, 1)], say, move)).locations.speech.unknown).toBe(1);
  expect(evidence(trace([span("bathroom", 1)], say, move)).locations.speech.unknown).toBe(1);
  expect(evidence(trace(spans, move, say, move)).locations.speech.unknown).toBe(1);
  expect(evidence(trace(spans, move, say)).locations.speech.currentDifferent).toBe(1);
});

it("checks the other person's frame even for a handoff with no named surface", () => {
  const t = trace([span("kitchen"), span("living room", 0, 3, "b")], { ...hand, spot: "" });
  expect(evidence(t).locations.handoffs).toMatchObject({ current: 1, currentDifferent: 1 });
  const moved = trace([span("kitchen"), span("kitchen", 0, 1, "b"), span("bathroom", 1, 3, "b")],
    hand, { ...move, agent: "b" });
  expect(evidence(moved).locations.handoffs).toMatchObject({ earlier: 1, earlierDifferent: 0 });
  expect(evidence(trace([span("kitchen")], hand)).locations.handoffs.unknown).toBe(1);
  expect(evidence(trace([span("open room")], drop)).locations.transfers.unknown).toBe(1);
  expect(evidence(trace([{ ...span("open room"), zone: "living room" }], drop)).locations.transfers.currentDifferent).toBe(0);
});
