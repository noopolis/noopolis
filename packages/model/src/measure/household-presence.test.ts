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

it("partitions time once per pair, with sleeping, missing and unshown activity kept separate", () => {
  const run = sample(inside, span("p", 0, 15),
    span("q", 0, 2, "flat", "bedroom", "sleep"), span("q", 2, 3, "flat", "kitchen"),
    span("q", 3, 4, "flat", "doorway"), span("q", 4, 5, "office"),
    span("q", 5, 8, "flat", "bedroom", "read"), span("q", 8, 10), span("q", 11, 15));
  const pairs = auditBehavior(run).review.householdPairs;
  expect(pairs.map(v => [v.first, v.second])).toEqual([["p", "q"], ["p", "c"], ["q", "c"]]);
  expect(pairs[0]).toMatchObject({
    seconds: { missing: 2, sleeping: 4, outsideHome: 4, differentRooms: 2, sameRoom: 18 },
    sameRoom: { bothActive: 0, oneActive: 6, neitherShown: 12 }, visits: 2,
    longestTogether: { earlier: 10, t: 18, seconds: 10, withActivitySec: 6, reachesCutoff: false },
    longestNoActivity: { earlier: 22, t: 28, seconds: 8, reachesCutoff: true },
  });
  for (const v of pairs) {
    const total = (values: number[]) => values.reduce((s, n) => s + n, 0);
    expect(total(Object.values(v.seconds))).toBe(30);
    expect(total(Object.values(v.sameRoom))).toBe(v.seconds.sameRoom);
  }
});

it("counts only interior prompts and speech, keeps an open studio shared across zones and separates adjacent rooms", () => {
  const run = sample(
    { ...span("p", 0, 6, "flat", "open room", "read"), zone: "sofa" },
    { ...span("q", 0, 2, "flat", "open room", "pour"), zone: "kitchen" },
    span("q", 2, 6, "flat", "open room"), span("p", 6, 10), span("q", 6, 10),
    span("p", 10, 15, "flat", "sink"), span("q", 10, 15, "flat", ""));
  const { speech, sense } = buildBehaviorTrace({ simSecondsPerTick: 2, durationSec: 30, worldEvents: [
    { tick: 0, kind: "arrive", agent: "p", place: "flat" },
    ...[0, 1, 5, 6].flatMap(tick => [
      { tick, kind: "wake", agent: "p", text: "Turn." }, { tick, kind: "say", agent: "q", text: "Hi." },
    ]),
  ] });
  const trace = { ...run, sense, speech, households: [{ home: "flat", members: ["p", "q"], children: [] }] };
  const audit = auditBehavior(trace);
  expect(audit.review.households).toEqual([]);
  expect(audit.review.householdPairs[0]).toMatchObject({
    seconds: { sameRoom: 20, missing: 10 }, sameRoom: { bothActive: 4, oneActive: 8, neitherShown: 8 }, visits: 2,
    longestTogether: { startsAtOpening: true, seconds: 12, withActivitySec: 12, first: { prompts: 2 }, second: { lines: 2 } },
    longestNoActivity: { clock: "00:00:12", seconds: 8, first: { prompts: 0 }, second: { lines: 0 } },
  });
  expect(observerTimeline(trace, audit).pairs.filter(v => v.label.includes("p and q awake"))).toHaveLength(2);
});

it("uses only observed seconds in a partial tick and cannot treat missing frames as a shared room", () => {
  const run = sample(span("p", 0, 15), span("q", 0, 15));
  const pair = auditBehavior({ ...run, durationSec: 29 }).review.householdPairs[0];
  expect(pair?.longestTogether).toMatchObject({ seconds: 29, t: 28 });
  expect(observerTimeline(run).pairs.filter(v => v.label.includes("p and q awake"))).toHaveLength(1);
  expect(auditBehavior(sample()).review.householdPairs[0]).toMatchObject({
    seconds: { missing: 30, sameRoom: 0 }, visits: 0, longestTogether: null, longestNoActivity: null,
  });
});

it("counts choices after a minute together, including a departure decision and simultaneous starts", () => {
  const run = buildBehaviorTrace({ simSecondsPerTick: 2, durationSec: 184, worldEvents: [
    { tick: 0, kind: "arrive", agent: "p", place: "flat" },
    { tick: 29, kind: "wake", agent: "p", text: "Too soon." },
    { tick: 30, kind: "wake", agent: "p", text: "Eating.", visibleTasks: ["lunch"], heardLines: [] },
    { tick: 30, kind: "verb", agent: "p", verb: "wait", ok: true },
    { tick: 31, kind: "wake", agent: "q", text: "Yes." },
    { tick: 31, kind: "say", agent: "q", to: "p", text: "Hey." },
    { tick: 31, kind: "wake", agent: "p", text: "Yes." },
    { tick: 31, kind: "say", agent: "p", to: "q", text: "So." },
    { tick: 60, kind: "wake", agent: "p", text: "Only fifty-eight seconds." },
    { tick: 61, kind: "wake", agent: "p", text: "Leaving." },
    { tick: 62, kind: "wake", agent: "p", text: "Gone." },
  ], body: { frames: 92, spans: [
    span("p", 0, 61), span("p", 61, 92, "office"), { ...span("q", 0, 30, "flat", "bedroom", "eat"), taskId: "lunch" },
    span("q", 30, 92),
  ] } });
  const choices = auditBehavior({ ...run, households }).review.householdPairs[0]?.afterQuietMinute;
  expect(choices).toMatchObject([
    { t: 60, earlier: 0, seconds: 60, waited: true, spoke: false, otherTaskShown: true, heardLineCount: 0 },
    { t: 62, agent: "q", spoke: true, addressedPartner: true, simultaneous: true },
    { t: 62, agent: "p", spoke: true, addressedPartner: true, simultaneous: true },
    { t: 122, earlier: 62, spoke: false, waited: false, otherTaskShown: null, heardLineCount: null },
  ]);
});

it("resets the minute at a room or coverage change and excludes ambiguous double decisions", () => {
  const run = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 200, worldEvents: [
    { tick: 0, kind: "arrive", agent: "p", place: "flat" },
    ...[60, 104, 105, 105, 106, 163, 164, 200].map(tick => ({ tick, kind: "wake", agent: "p", text: "Hello" })),
  ], body: { frames: 200, spans: [
    span("p", 0, 108), span("p", 108, 200, "flat", "dining"),
    span("q", 0, 44), span("q", 45, 108), span("q", 108, 200, "flat", "dining"),
  ] } });
  expect(auditBehavior({ ...run, households }).review.householdPairs[0]?.afterQuietMinute.map(w => w.t)).toEqual([106]);
});

function atDecision(events: Record<string, unknown>[], before = true, working = false) {
  const prompt = { kind: "wake", agent: "p", text: "Choose.", visibleTasks: ["new", "old"] };
  const run = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 61, worldEvents: [
    { tick: 0, kind: "arrive", agent: "p", place: "flat" },
    ...(before ? [...events, prompt] : [prompt, ...events]).map(e => ({ tick: 60, ...e })),
  ], body: { frames: 61, spans: [
    span("p", 0, 61), { ...span("q", 0, 60, "flat", "bedroom", working ? "read book" : ""), taskId: working ? "old" : "" },
    span("q", 60, 61, "flat", "dining"),
  ] } });
  return auditBehavior({ ...run, households }).review.householdPairs[0]?.afterQuietMinute;
}

it("checks whether a partner left or fell asleep before the decision within the same tick", () => {
  for (const event of [
    { agent: "q", kind: "spot", room: "dining", place: "flat" },
    { agent: "q", kind: "go", place: "shop" }, { agent: "q", kind: "sleep" },
    { agent: "p", kind: "spot", room: "dining", place: "flat" },
  ]) {
    expect(atDecision([event])).toEqual([]);
    expect(atDecision([event], false)).toHaveLength(1);
  }
  expect(atDecision([{ agent: "q", kind: "spot", room: "bedroom", spot: "desk", place: "flat" }])).toHaveLength(1);
});

it("attributes only the partner's current work at the moment of the prompt", () => {
  const end = { agent: "q", kind: "task_end", taskId: "old", status: "completed" };
  const start = { agent: "q", kind: "used", durationSec: 10, taskId: "new", action: "write", prop: "poem" };
  expect(atDecision([end], true, true)).toMatchObject([{ otherActivity: "", otherTaskShown: null }]);
  expect(atDecision([end], false, true)).toMatchObject([{ otherActivity: "read book", otherTaskShown: true }]);
  expect(atDecision([end, start], true, true)).toMatchObject([{ otherActivity: "write poem", otherTaskShown: true }]);
  expect(atDecision([start, end], true, true)).toMatchObject([{ otherActivity: "write poem", otherTaskShown: true }]);
});

it("an overlapping body record can prove neither solitude nor company, independent of the order stored", () => {
  const mother = span("p", 0, 15), other = span("p", 3, 6, "market");
  for (const records of [[mother, other], [other, mother]]) {
    const input = sample(inside, span("q", 0, 15, "shop"), ...records);
    const audit = auditBehavior(input);
    expect(audit.activity.incompleteActors).toEqual([{ agent: "p", frames: 12 }]);
    expect(audit.review.households[0]?.seconds).toMatchObject({ together: 24, unknown: 6, away: 0 });
    expect(audit.review.householdPairs.find(p => p.first === "p" && p.second === "c")).toMatchObject({
      seconds: { sameRoom: 24, missing: 6 }, visits: 2, longestTogether: { seconds: 18 },
    });
  }
});

it("the couple view and minute grid agree about explicit idle labels and tasks without labels", () => {
  const run = sample(inside, span("q", 0, 15, "flat", "bedroom", "waiting"), { ...span("p", 0, 15), taskId: "work" });
  const display = observerTimeline(run);
  expect(display.minutes[0]?.actors.map(a => a.busy)).toEqual([0, 30, 0]);
  expect(display.summary.householdPairs.find(p => p.first === "p" && p.second === "q")?.sameRoom)
    .toEqual({ approaching: 0, bothActive: 0, oneActive: 30, neitherShown: 0 });
});

it("keeps the opening room separate from a return even if both are in the first minute", () => {
  const say = (tick: number, room = "bedroom", band = "clear") => [
    { tick, kind: "say", agent: "p", place: "flat", room, line: String(tick), text: "Hi." },
    { tick: tick + 1, kind: "heard", agent: "q", line: String(tick), band, text: "Hi." },
  ];
  const trace = buildBehaviorTrace({ durationSec: 72, simSecondsPerTick: 2,
    worldEvents: [...say(0), ...say(4), ...say(10), ...say(12), ...say(13, "kitchen"), ...say(16, "bedroom", "gist"), ...say(30)],
    body: { frames: 36, spans: [span("p", 0, 36), span("q", 0, 6), span("q", 6, 10, "flat", "kitchen"), span("q", 10, 36)] },
  });
  trace.households = [{ home: "flat", members: ["p", "q"], children: [] }];
  const [pair] = auditBehavior(trace).review.householdPairs;
  expect(pair).toMatchObject({
    opening: { visits: 1, seconds: 12, lines: 1, clear: 1, firstMinuteSeconds: 12, firstMinuteClear: 1 },
    later: { visits: 1, seconds: 52, lines: 3, clear: 2, firstMinuteSeconds: 40, firstMinuteLines: 2, firstMinuteClear: 1 },
  });
});
