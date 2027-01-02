import { expect, it } from "vitest";
import { sharedMeals } from "./shared-meals.ts";
import { buildBehaviorTrace, type BodySpan } from "./index.ts";

it("counts exact simultaneous eating without summing people, bridging a gap or assuming a visitor ate", () => {
  const t = buildBehaviorTrace({ worldEvents: [], durationSec: 100, simSecondsPerTick: 5 });
  const eat = (agent: string, begin: number, end: number, rest?: Partial<BodySpan>): BodySpan =>
    ({ agent, begin, end, place: "flat", room: "kitchen", activity: "eat table", sleeping: false, taskId: agent, ...rest });
  t.body = { frames: 20, spans: [
    eat("a", 1, 12), eat("b", 2, 6), eat("b", 7, 14), eat("visitor", 3, 5, { activity: "read" }),
    eat("c", 5, 7), eat("n", 1, 12, { room: "bedroom" }), eat("x", 1, 12, { sleeping: true }),
  ] };
  const meals = sharedMeals(t);
  expect(meals.sharedSec).toBe(50);
  expect(meals.allPresentEatingSec).toBe(40);
  expect(meals.pairs).toEqual([
    { place: "flat", room: "kitchen", first: "a", second: "b", seconds: 45 },
    { place: "flat", room: "kitchen", first: "a", second: "c", seconds: 10 },
    { place: "flat", room: "kitchen", first: "b", second: "c", seconds: 5 },
  ]);
  expect(meals.intervals.find(i => i.eaters.length === 3)?.seconds).toBe(5);
  expect(meals.intervals.every(i => !i.eaters.includes("visitor"))).toBe(true);
  expect(sharedMeals({ ...t, body: { frames: 0, spans: [] } }).intervals).toEqual([]);
});

const span = (agent: string, begin: number, end: number, activity = "", rest?: Partial<BodySpan>): BodySpan =>
  ({ agent, begin, end, place: "flat", room: "kitchen", activity, sleeping: false, taskId: activity ? agent : "", ...rest });
const event = (tick: number, kind: string, more: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "guest", place: "flat", room: "kitchen", ...more });
const meal = (spans: BodySpan[], worldEvents: ReturnType<typeof event>[] = [], durationSec = 100) => {
  const t = buildBehaviorTrace({ worldEvents: [event(0, "arrive"), ...worldEvents], durationSec, simSecondsPerTick: 5 });
  t.body = { frames: Math.ceil(durationSec / 5), spans };
  return sharedMeals(t);
};
const household = [span("a", 0, 4), span("a", 4, 12, "eat table"), span("a", 12, 20),
  span("b", 0, 6, "cook"), span("b", 6, 13, "eat table"), span("b", 13, 20)];
const line = event(3, "say", { agent: "a", text: "It's ready!", line: "L", estimatedSpeechSec: 5 });
const heard = event(4, "heard", { line: "L", band: "clear" });

it("distinguishes a missed opportunity from a choice to eat later, with heard speech and actual presentation separate", () => {
  const guests = [...household, span("guest", 0, 7), span("guest", 7, 14), span("guest", 14, 20, "eat")];
  const admitted = [event(2, "verb", { verb: "wait", ok: true }), line, heard];
  const late = event(14, "wake", { heardLines: ["L"], text: "That was earlier." });
  const result = meal(guests, [...admitted, late]).opportunities;
  expect(result[0]).toMatchObject({ t: 20, observedSec: 45, beganEatingSec: 50, firstPromptSec: null,
    status: "meal-ended", wait: true, lastEatingSecAgo: null, heard: [{ line: "L", presented: false }] });
  expect(result.filter(r => r.agent === "guest")).toHaveLength(1);
  expect(result.find(r => r.agent === "a")?.lastEatingSecAgo).toBe(10);
  const seen = event(5, "wake", { visibleTasks: ["a"], heardLines: ["L"], text: "A is using the table to eat. A said: “It's ready!”" });
  expect(meal(guests, [...admitted, seen]).opportunities[0]).toMatchObject({ status: "meal-ended",
    firstPromptSec: 5, visibleTaskSec: 5, visibilityRecorded: true, heard: [{ line: "L", presented: true }] });
  expect(meal(guests, [event(4, "wake", { visibleTasks: [], text: "Quiet." })]).opportunities[0])
    .toMatchObject({ firstPromptSec: null, sameTickPrompt: true, visibilityRecorded: true, visibleTaskSec: null });
  const wrong = event(5, "wake", { visibleTasks: ["b"], text: "Different task" });
  expect(meal(guests, [wrong]).opportunities[0]).toMatchObject({ firstPromptSec: 5, visibleTaskSec: null });
});

it("does not manufacture opportunities while asleep, working, across areas, on entry or on missing onset", () => {
  const others = [span("s", 0, 20, "", { sleeping: true }), span("r", 0, 20, "read book"),
    span("busy", 0, 20, "", { taskId: "job" }), span("elsewhere", 0, 20, "", { zone: "bedroom" }),
    span("new", 4, 20), span("unknown", 0, 3), span("unknown", 4, 20)];
  expect(meal([...household, ...others]).opportunities).toEqual([]);
  expect(meal([span("a", 0, 12, "eat"), span("guest", 0, 20)]).opportunities).toEqual([]);
  expect(meal([span("a", 0, 1), span("a", 4, 12, "eat"), span("guest", 0, 20)]).opportunities).toEqual([]);
});

it("clips partial frames, gaps and departures and can see the prompt on the tick that led to joining", () => {
  const guest = span("guest", 0, 6);
  const wake = event(6, "wake", { text: "A is using the table to eat.", visibleTasks: ["a"] });
  const trial = (s: BodySpan, sec = 100) => meal([...household, guest, s], [wake], sec).opportunities[0];
  expect(trial(span("guest", 6, 20, "eat"))).toMatchObject({ firstPromptSec: 10, visibleTaskSec: 10, status: "joined" });
  expect(trial(span("guest", 7, 20, "eat"))).toMatchObject({ firstPromptSec: null, beganEatingSec: null, status: "gap" });
  expect(trial(span("guest", 6, 20, "", { room: "bathroom" }))).toMatchObject({ observedSec: 10, status: "left" });
  expect(trial(span("guest", 6, 20, "read book"))).toMatchObject({ observedSec: 10, status: "occupied" });
  expect(trial(span("guest", 6, 20), 37)).toMatchObject({ observedSec: 17, status: "recording-ended" });
  expect(meal(household, [], 37).sharedSec).toBe(7);
});

it("separates company from joint eating, and an opportunity to speak from speech or waiting", () => {
  const visits = meal([...household, span("guest", 4, 8), span("guest", 12, 14)], [
    event(4, "wake", { agent: "a" }), event(5, "wake", { agent: "a" }),
    event(5, "verb", { agent: "a", verb: "wait", ok: true }), event(7, "say", { agent: "a", text: "Hello." }),
    event(12, "wake", { agent: "a" }), event(13, "wake", { agent: "b" }),
  ]).company;
  expect(visits).toMatchObject([
    { agent: "a", t: 20, seconds: 40, withAnotherEaterSec: 30, prompts: 1, firstPromptSec: 5, waits: 1, lines: 1 },
    { agent: "b", t: 30, seconds: 35, withAnotherEaterSec: 30, prompts: 0, firstPromptSec: null, waits: 0, lines: 0 },
  ]);
  expect(meal([span("guest", 0, 20), span("a", 0, 4, "eat"), span("a", 6, 8, "eat")]).company.map(v => v.seconds)).toEqual([20, 10]);
});

it("measures both starts once despite changes of company, task id or activity detail", () => {
  const span = (agent: string, begin: number, end: number, activity = "eat table", room = "kitchen"): BodySpan =>
    ({ agent, begin, end, place: "flat", room, activity, sleeping: false, taskId: agent + begin });
  const trace = buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 5, worldEvents: [],
    body: { frames: 12, spans: [span("a", 0, 2, "idle"), span("a", 2, 5), span("a", 5, 9, "eating"), span("a", 10, 12),
      span("b", 0, 3, "read"), span("b", 3, 12), span("c", 4, 7, "read")] } });
  expect(sharedMeals(trace).starts).toMatchObject([
    { first: "a", second: "b", gapSec: 5, earlier: 10, t: 15, overlapSec: 30 },
    { first: "b", second: "a", gapSec: null, t: 50, overlapSec: 10 },
  ]);
  expect(trace.body?.spans[1]?.end).toBe(5);
});

it("does not infer starts at a cutoff, on room entry or during a gap, and keeps simultaneous starts", () => {
  const span = (agent: string, begin: number, end: number, activity: string, room = "kitchen"): BodySpan =>
    ({ agent, begin, end, activity, room, sleeping: false, place: "flat", taskId: "" });
  const starts = (earlier: BodySpan[]) => sharedMeals(buildBehaviorTrace({ worldEvents: [], durationSec: 10, simSecondsPerTick: 1,
    body: { frames: 10, spans: [...earlier, span("a", 2, 5, "eat"), span("b", 0, 2, "read"), span("b", 2, 8, "eat")] } })).starts;
  expect(starts([])[0]?.gapSec).toBeNull();
  expect(starts([span("a", 0, 1, "read")])[0]?.gapSec).toBeNull();
  expect(starts([span("a", 0, 2, "eat", "patio")])[0]?.gapSec).toBeNull();
  expect(starts([span("a", 0, 2, "read")])[0]).toMatchObject({ gapSec: 0, overlapSec: 3 });
});
