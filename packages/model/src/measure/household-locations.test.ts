import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, renderScreenplay, type BehaviorTrace, type BodySpan } from "./index.ts";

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

it("shows position as well as common room, keeping event and body accounts independent", () => {
  const living = { ...span("open room", 0, 1), zone: "living room" };
  const kitchen = { ...span("open room", 1, 3), zone: "kitchen" };
  const t = trace([living, kitchen],
    { ...move, room: "open room", spot: "kitchen" },
    { ...say, spot: "living room", room: "open room", zone: "living room" },
    { ...at, kind: "task_end", status: "completed", room: "open room", zone: "kitchen", action: "eat" },
    { ...say, tick: 2, line: "other", spot: "", room: "open room", text: "Thanks." });
  const script = renderScreenplay(t, { observableOnly: true });
  expect(script).toContain("[flat/open room · living room · arrival spot doorway] *a seen");
  expect(script).toContain("[flat/open room · kitchen] *a walks to kitchen");
  expect(script).toContain("[flat/open room · kitchen] *a seen");
  expect(script).toContain("[flat/open room · kitchen] *a completed eat");
  expect(script).toContain("[flat/open room · living room] a (heard:");
  expect(script).toContain("[flat/open room] a (heard:");
  expect(renderScreenplay(t)).not.toContain("open room ·");
  expect(evidence(t).locations.speech.currentDifferent).toBe(1);
});

it("composes an invitation with both positions at speech onset, keeping the receipt separate", () => {
  const invite = { ...say, spot: "kitchen", room: "kitchen", text: "Alright, Bruno. Let’s head to the kitchen and grab breakfast." };
  const heard = { kind: "heard", agent: "b", line: "a", band: "clear", called: true, tick: 2 };
  const both = [span("kitchen"), span("kitchen", 0, 2, "b"), span("bedroom", 2, 3, "b")];
  const run = trace(both, invite, heard);
  expect(evidence(run).locations.destinations).toEqual([expect.objectContaining({
    destination: "kitchen", form: "invitation", speaker: "here", listeners: [{ agent: "b", band: "clear", position: "here" }],
  })]);
  const timeline = observerTimeline(run);
  expect(timeline.summary.continuity.roomDestinations).toMatchObject({ lines: 1, here: 1, withNamedListener: 1 });
  expect(timeline.pairs.some(p => p.label.includes("already in kitchen") && p.label.includes("b"))).toBe(true);
  expect(evidence(trace(both, invite, { ...heard, called: false })).locations.destinations[0]?.listeners).toEqual([]);
});

it("leaves invitation locations open when a room changes later that tick or the sources disagree", () => {
  const invite = { ...say, text: "Let's go back to the living room." };
  const heard = { kind: "heard", agent: "b", line: "a", band: "clear", called: true, tick: 1 };
  for (const t of [
    trace([span("living room", 0, 1), span("bathroom", 1)], invite, move, heard),
    trace([span("open room")], invite, heard), trace([span("kitchen")], invite, heard), trace([], invite, heard),
  ]) {
    expect(evidence(t).locations.destinations[0]).toMatchObject({ speaker: "unknown", listeners: [{ position: "unknown" }] });
    expect(observerTimeline(t).pairs.some(p => p.label.includes("already in living room"))).toBe(false);
  }
  const someone = { ...say, spot: "table", room: "open room", zone: "kitchen", text: "I'm heading to the bathroom." };
  expect(evidence(trace([{ ...span("open room"), zone: "kitchen" }], someone)).locations.destinations[0])
    .toMatchObject({ speaker: "elsewhere", form: "self", destination: "bathroom" });
});

it("distinguishes a room destination from a surface, a quote, a question or a later suggestion", () => {
  for (const text of ["Let's go to the kitchen table.", "I'll go to the kitchen window.", "“I'm heading to the bathroom.”",
    "When he comes, let's go to the bedroom.", "I'm walking to the kitchen later.", "Shall we go to the kitchen?",
    "Heading to the kitchen?", "Maybe let's go to the bathroom.", "Let's wait in the living room."]) {
    expect(evidence(trace([span("living room")], { ...say, text })).locations.destinations).toEqual([]);
  }
  for (const kind of ["phone", "post"]) {
    expect(evidence(trace([span("living room")], { ...say, kind, text: "Let's go to the living room." })).locations.destinations).toEqual([]);
  }
  const other = trace([span("living room"), span("bedroom", 0, 3, "b")], { ...say, to: "b", text: "Let's head into the living room!" });
  expect(evidence(other).locations.destinations[0]).toMatchObject({ speaker: "here",
    listeners: [{ agent: "b", position: "elsewhere", band: "unknown" }] });
  expect(observerTimeline(other).summary.continuity.roomDestinations.withNamedListener).toBe(0);
});
