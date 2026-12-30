import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, type BodySpan } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";
const row = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ agent: "p", tick, kind, place: "market", room: "aisle 1", ...fields });
const span = (begin: number, end: number, room = "aisle 1", override: Partial<BodySpan> = {}): BodySpan =>
  ({ agent: "p", place: "market", begin, end, activity: "", taskId: "", sleeping: false, room, ...override });
const cue = row(1, "spot", { spot: "aisle 1" });
const hear = row(6, "wake", { heardLines: ["L"] });
const promise = row(6, "say", { to: "q", text: "All paid up. I'll wait outside." });
function run(spans: BodySpan[], ...events: Record<string, unknown>[]) {
  return buildBehaviorTrace({ worldEvents: [row(0, "arrive"), cue, hear, ...events],
    simSecondsPerTick: 1, durationSec: 160, body: { frames: 160, spans } });
}
const report = (spans: BodySpan[], ...events: Record<string, unknown>[]) => auditBehavior(run(spans, ...events)).review;

it("retains a censored promise and the exact time after a reply with no new opportunity to act", () => {
  const t = run([span(1, 160)], promise);
  const seen = auditBehavior(t).review;
  expect(seen.outsidePlans).toMatchObject([{ outsideSec: 0, observedSec: 154, firstOutsideSec: null, stop: "recording-ended" }]);
  expect(seen.conversationAfterMove).toMatchObject([{ agent: "p", censored: true, nextPromptSec: null, stillSec: 154 }]);
  expect(observerTimeline(t).pairs.some(p => p.label.includes("154s observed idle"))).toBe(true);
});

it("distinguishes reaching outside and getting a prompt from actually waiting there", () => {
  const t = report([span(1, 18), span(18, 63, "outside"), span(63, 77, "produce"),
    span(77, 90, "", { place: "", activity: "walking" })], promise, row(17, "wake"));
  expect(t.outsidePlans).toMatchObject([{ firstOutsideSec: 12, outsideSec: 45, observedSec: 71, nextPromptSec: 11, stop: "departure" }]);
  expect(t.conversationAfterMove).toMatchObject([{ censored: false, nextPromptSec: 11, stillSec: 11 }]);
  expect(report([span(1, 160)], promise, row(6, "verb", { verb: "wait", ok: true })).conversationAfterMove).toEqual([]);
  expect(report([span(1, 160, "aisle 1", { activity: "read" })], promise).conversationAfterMove[0]?.stillSec).toBe(0);
});

it("does not bridge a blind stretch, assume the destination or resolve a conditional plan", () => {
  expect(report([span(1, 17), span(22, 160, "outside")], promise).outsidePlans[0])
    .toMatchObject({ stop: "gap", outsideSec: 0, observedSec: 11 });
  expect(report([span(1, 160)], { ...promise, place: "passing:stairs", text: "I'll wait out front. See if she needs anything." })
    .outsidePlans[0]).toMatchObject({ stop: "unclear-destination", observedSec: 0 });
  for (const text of ["If you're delayed, I'll wait outside.", "I'll wait outside later.", "I'll wait outside tomorrow.", "Please wait outside."]) {
    expect(report([span(1, 160)], { ...promise, text }).outsidePlans).toEqual([]);
  }
});

it("keeps a reply during an indoor crossing out of idle time and preserves the prompt clock", () => {
  for (const [next, idle, crossing] of [[17, 6, 5], [8, 0, 2]] as const) {
    const t = buildBehaviorTrace({ worldEvents: [row(0, "arrive"), { ...cue, durationSec: 10 }, hear, promise, row(next, "wake")],
      simSecondsPerTick: 1, durationSec: 160, body: { frames: 160, spans: [span(1, 160)] } });
    expect(auditBehavior(t).review.conversationAfterMove[0]).toMatchObject({
      nextPromptSec: next - 6, stillSec: idle, remaining: 5, approachSec: crossing });
  }
});
