import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, type BodySpan } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";

const span = (agent: string, begin: number, end: number, place = "flat", room = "bedroom", activity = ""): BodySpan =>
  ({ agent, begin, end, place, room, activity, taskId: "", sleeping: activity === "sleep" });
const households = [{ home: "flat", members: ["p", "q", "c"], children: ["c"] }];
const inside = span("c", 0, 15);
const out = span("p", 0, 15, "office", "desk");
const sample = (...spans: BodySpan[]) => ({ ...buildBehaviorTrace({
  worldEvents: [{ tick: 0, kind: "arrive", agent: "c", place: "flat" }],
  simSecondsPerTick: 2, durationSec: 30, body: { frames: 15, spans },
}), households });
const check = (...spans: BodySpan[]) => auditBehavior(sample(...spans)).review.households[0];

it("separates a resident who is sleeping, at the door, away or missing and reports visitors during the interval", () => {
  const run = sample(inside, out, span("q", 0, 3, "flat", "living room", "sleep"), span("q", 3, 5, "flat", "outside"),
    span("q", 5, 8, "", "", "walking"), span("q", 8, 10, "market"), span("q", 12, 15, "work"), span("visitor", 6, 7));
  const audit = auditBehavior(run);
  expect(audit.review.households[0]).toMatchObject({
    seconds: { together: 6, threshold: 4, away: 16, unknown: 4, elsewhere: 0 },
    intervals: [
      { clock: "00:00:06", state: "threshold", seconds: 4, after: "away" },
      { state: "away", seconds: 10, visitorsSeenInside: ["visitor"], after: "unknown" },
      { state: "away", seconds: 6, before: "unknown", after: "cutoff", visitorsSeenInside: [] },
    ],
  });
  expect(observerTimeline(run, audit).pairs.filter(p => p.label.includes("other residents away"))).toHaveLength(2);
});

it("cannot infer absence from missing positions, unknown rooms or missing role data", () => {
  expect(check(inside, out)?.seconds.unknown).toBe(30);
  expect(check(inside, out, span("q", 0, 15, "", ""))?.seconds.unknown).toBe(30);
  expect(check(inside, out, span("q", 0, 15, "flat", ""))?.seconds.unknown).toBe(30);
  expect(check(out, span("c", 0, 15, "park"))?.seconds.elsewhere).toBe(30);
  expect(check(span("c", 0, 15, "flat", "outside"), out)?.intervals).toEqual([]);
  expect(auditBehavior({ ...sample(inside, out), households: [] }).review.households).toEqual([]);
  expect(auditBehavior({ ...sample(), households: [{ home: "flat", members: ["c"], children: ["c"] }] })
    .review.households[0]?.intervals).toEqual([]);
});
