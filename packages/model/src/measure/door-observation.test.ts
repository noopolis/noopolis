import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, type BodySpan } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";
const place = "home";
const span = (agent: string, begin: number, end: number, where = place): BodySpan => ({
  agent, begin, end, place: where, room: "bathroom", taskId: "", activity: "", sleeping: false,
});
const closed = { tick: 1, kind: "verb", verb: "go", place, agent: "q", ok: false, result: "The bathroom door is shut \u2014 Pat is inside." };
const prompt = { tick: 2, kind: "wake", agent: "q", place };
const arrived = { tick: 6, kind: "spot", agent: "q", place, room: "bathroom" };
function trace(spans: BodySpan[], ...events: Record<string, unknown>[]) {
  return buildBehaviorTrace({ worldEvents: [{ tick: 0, kind: "arrive", place, agent: "p" }, ...events],
    simSecondsPerTick: 2, durationSec: 20, body: { frames: 10, spans } });
}

it("finds a name supplied through the closed door, and a subsequent visit only before a departure or cutoff", () => {
  const attempts = (...events: Record<string, unknown>[]) => auditBehavior(trace([], ...events)).review.doors.attempts;
  expect(attempts(closed, prompt, arrived)).toMatchObject([{ supplied: "Pat", t: 2, nextPromptSec: 2, until: 12, stop: "entered" }]);
  expect(attempts({ ...closed, result: "The bathroom door is shut. Someone is inside." })).toMatchObject([
    { supplied: null, nextPromptSec: null, stop: "recording-ended", until: 20 }]);
  expect(attempts(closed, { ...prompt, kind: "go" }, arrived)).toMatchObject([{ until: 4, stop: "left-or-slept" }]);
});

it("joins consecutive co-occupancy but never crosses a gap, a home boundary or an exact changeover", () => {
  const t = trace([span("p", 0, 5), span("p", 5, 9), span("q", 4, 6), span("q", 7, 8),
    span("r", 0, 10, "elsewhere"), span("s", 9, 10)]);
  expect(auditBehavior(t).review.doors.overlaps).toMatchObject([
    { earlier: 8, t: 10, seconds: 4, people: ["p", "q"] }, { earlier: 14, t: 14, seconds: 2, people: ["p", "q"] },
  ]);
  expect(observerTimeline(t).pairs.filter(p => p.label.includes("bathroom"))).toHaveLength(2);
});
