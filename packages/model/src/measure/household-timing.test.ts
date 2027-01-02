import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const households = ["x", "y"].map(home => ({ home, members: [home + "1", home + "2"], children: [home + "1"] }));
function sequence(place: string, t: number, durationSec = 300, delay = 1) {
  const child = place + "1", adult = place + "2";
  const at = (tick: number, agent: string, kind: string, data = {}) => ({ place, tick, agent, room: "living room", kind, ...data });
  return [
    at(t - 5, adult, "arrive", { spot: "doorway" }),
    at(t, child, "wake", { text: "Home", timing: { source: "signal", lateSec: 0 } }),
    at(t, child, "say", { line: child, to: adult, text: "Got it?" }),
    at(t, adult, "heard", { line: child, band: "clear", as: child }),
    at(t + delay, adult, "wake", { text: child + " said: “Got it?”", heardLines: [child] }),
    at(t + delay, adult, "say", { line: adult, to: child, text: "Just milk." }),
    at(t + delay, adult, "spot", { spot: "kitchen", room: "kitchen" }),
    at(t + delay, child, "heard", { line: adult, band: "partial", text: "... milk.", as: adult }),
    at(t + delay + 1, child, "wake", { text: adult + " (partly heard) said: “... milk.”", heardLines: [adult] }),
    at(t + delay + 1, child, "used", { taskId: "t" + child, thing: "pencils", action: "draw", durationSec, timing: "choice" }),
  ];
}
const scene = (a = sequence("x", 120), b = sequence("y", 121)) => ({
  ...buildBehaviorTrace({ worldEvents: [...a, ...b].sort((x, y) => x.tick - y.tick), simSecondsPerTick: 1, durationSec: 300 }),
  households,
});
const timing = (trace = scene()) => auditBehavior(trace).review.householdTiming;

it("records one cross-home pair with separate prompt access, task timing and arrival evidence", () => {
  const r = timing();
  expect(r?.tasks).toMatchObject({ events: 2, pairs: 1, aligned: 1, interior: 1 });
  expect(r?.episodes).toMatchObject({ events: 2, aligned: 1, interior: 1, matches: [{ delta: 1, first: {
    firstPresented: true, replyPresented: true, receipt: "partial", wake: { source: "signal" },
    child: true, arrivalSec: 5, replySec: 1, workSec: 1, moved: "kitchen", task: { label: "draw pencils", timing: "choice" },
  } }] });
  expect(r?.episodes.controls).toHaveLength(112);
  expect(r?.episodes.controls.some(c => c.count)).toBe(false);
  expect(observerTimeline(scene()).pairs.some(p => p.label.includes("parallel exchanges"))).toBe(true);
});

it("applies each offset to the whole sequence without shifting the response away from its own context", () => {
  const r = timing(scene(sequence("x", 120), sequence("y", 130)));
  expect(r?.episodes.matches).toEqual([]);
  expect(r?.episodes.controls.filter(c => c.count).map(c => c.offset)).toEqual([-9, -10, -11]);
  expect(timing(scene(sequence("x", 15), sequence("y", 15)))?.episodes).toMatchObject({ eligible: 0, interior: 0, matches: [{ inside: false }] });
  expect(timing(scene(sequence("x", 235), sequence("y", 235)))?.episodes.eligible).toBe(0);
});

it("does not mix households, visitors, unrelated replies, elapsed times or durations", () => {
  expect(timing({ ...scene(), households: [] })).toBeNull();
  expect(timing({ ...scene(), simSecondsPerTick: 5 })).toBeNull();
  expect(timing(scene(sequence("x", 100), sequence("x", 100)))?.tasks.pairs).toBe(0);
  expect(timing(scene(sequence("x", 100), sequence("unknown", 100)))?.tasks.events).toBe(1);
  expect(timing(scene(sequence("x", 100), sequence("y", 100, 500)))?.tasks.matches).toEqual([]);
  expect(timing(scene(sequence("x", 100), sequence("y", 100, 300, 2)))?.episodes.matches).toEqual([]);
  const y = sequence("y", 120).map(e => e.kind === "say" && e.agent === "y2" ? { ...e, to: "guest" } : e);
  expect(timing(scene(undefined, y))?.episodes.events).toBe(1);
  const lost = sequence("y", 120).filter(e => e.kind !== "wake");
  expect(timing(scene(undefined, lost))?.episodes.matches[0]?.second.replyPresented).toBeNull();
});

it("uses the next spoken line in that home, including an interruption by a visitor", () => {
  const guest = { tick: 120, agent: "guest", room: "living room", kind: "say", line: "guest", to: "x1", text: "Here." };
  const interrupted = (place: string) => timing(scene([...sequence("x", 120), { ...guest, place }]));
  expect(interrupted("x")?.episodes.events).toBe(1);
  expect(interrupted("lobby")?.episodes.events).toBe(2);
});
