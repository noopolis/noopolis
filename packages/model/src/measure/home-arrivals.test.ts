import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, renderScreenplay, type BodySpan } from "./index.ts";

const visit = { place: "flat", agent: "guest", spot: "doorway", room: "open room" };
const arrival = { ...visit, tick: 2, kind: "arrive" };
const greeting = { ...visit, tick: 3, kind: "say", text: "Nico?" };
const enter = { ...visit, kind: "spot", tick: 4, spot: "living room", durationSec: 10 };
const leave = { ...visit, kind: "go", place: "market", tick: 4 };
const location = (agent: string, place: string, begin = 0, end = 20): BodySpan => ({
  agent, begin, end, place, room: "open room", zone: "living room", taskId: "", activity: "", sleeping: false,
});
const run = (hosts: BodySpan[], ...moves: Record<string, unknown>[]) => ({
  ...buildBehaviorTrace({ durationSec: 20, simSecondsPerTick: 1, body: { frames: 20,
    spans: [...hosts, location("guest", "flat", 2)] },
    worldEvents: [{ tick: 0, kind: "arrive", agent: "host", place: "market" }, arrival, greeting, ...moves] }),
  households: [{ home: "flat", members: ["host"], children: [] }],
});

it("shows the door and room at once and does not treat a living room frame as a move inside", () => {
  const t = run([location("host", "market")], leave);
  expect(auditBehavior(t).review.homeArrivals).toMatchObject([{ spot: "doorway", residents: "away",
    room: "open room", earlier: 2, interior: null, departure: "00:00:04" }]);
  const text = renderScreenplay(t, { observableOnly: true });
  expect(text).toContain("arrives at the doorway");
  expect(text).toContain("living room · arrival spot doorway");
  expect(text).toContain("[flat/open room · doorway] guest");
  expect(observerTimeline(t).pairs.some(p => p.label.includes("no interior move recorded"))).toBe(true);
});

it("uses observed ordering, enforces resident evidence at each instant, and keeps missing frames unknown", () => {
  expect(auditBehavior(run([], leave, enter)).review.homeArrivals[0]).toMatchObject({ residents: "unknown", interior: null });
  const t = run([location("host", "market", 0, 3), location("host", "flat", 3)], enter, leave);
  expect(auditBehavior(t).review.homeArrivals[0]).toMatchObject({ residents: "away",
    interior: { t: 4, spot: "living room", residents: "present" } });
  expect(auditBehavior({ ...t, households: [] }).review.homeArrivals).toEqual([]);
  expect(auditBehavior({ ...t, households: [{ home: "flat", members: ["guest"], children: [] }] }).review.homeArrivals).toEqual([]);
});
