import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "./index.ts";

it("retains quiet minutes, partial tails and missing frames across midnight without revealing hidden context", () => {
  const t = buildBehaviorTrace({ worldEvents: [
    { tick: 0, minute: 1439, agent: "p", kind: "arrive", place: "home" },
    { tick: 1, agent: "p", kind: "wake", text: "secret recall", heardLines: [] },
    { tick: 1, agent: "p", kind: "verb", verb: "wait", ok: true, params: { for: "secret wait" } },
    { tick: 1, agent: "p", kind: "decided", text: "secret decision", outcome: "wait" },
    { tick: 12, agent: "p", kind: "say", text: "Morning, love", place: "home", room: "kitchen" },
  ], simSecondsPerTick: 5, durationSec: 125 });
  const actor = { agent: "p", place: "home", room: "kitchen", activity: "make tea kettle", sleeping: false, taskId: "a" };
  t.body = { frames: 24, spans: [
    { ...actor, begin: 0, end: 13 }, { ...actor, begin: 14, end: 24, activity: "walking", taskId: "" },
    { ...actor, begin: 24, end: 25, sleeping: true, activity: "", taskId: "" },
  ] };
  const timeline = observerTimeline(t);
  expect(timeline.cast).toEqual(["p"]);
  expect(timeline.minutes.map(m => m.clock)).toEqual(["23:59:00", "00:00:00", "00:01:00"]);
  expect(timeline.minutes[0]?.actors[0]).toMatchObject({ observed: 60, waits: 1, busy: 60, walking: 0, lines: 0 });
  expect(timeline.minutes[1]?.actors[0]).toMatchObject({ observed: 55, busy: 5, walking: 50, lines: 1, words: 2 });
  expect(timeline.minutes[2]).toMatchObject({ seconds: 5, actors: [{ observed: 5, asleep: 5, busy: 0 }] });
  expect(JSON.stringify(timeline)).not.toContain("secret");
  expect(timeline.minutes[1]?.events.map(e => e.text).join(" ")).toContain("Morning, love");
});

it("counts speakers even if there is no body data", () => {
  const t = buildBehaviorTrace({ durationSec: 180, worldEvents: [{ kind: "say", tick: 0, agent: "p", text: "Hello p2" }] });
  const report = observerTimeline(t);
  expect(report.minutes).toHaveLength(3);
  expect(report.minutes[0]?.events[0]?.participants).toEqual(["p"]);
  expect(report.minutes[0]?.actors[0]).toMatchObject({ lines: 1, observed: 0 });
});

it("links a turn to earlier words actually presented, even when intervening speech sounds like the reply", () => {
  const hear = (band = "clear", mask = "", quote = "Just coffee.", estimatedSpeechSec = 1) => {
    const room = { place: "market", room: "checkout" };
    const rows = [
      { tick: 0, kind: "say", agent: "a", to: "b", line: "1", text: "Just coffee.", estimatedSpeechSec },
      { tick: 1, kind: "heard", agent: "b", line: "1", band, ...(mask && { text: mask }), as: "Anna" },
      { tick: 1, kind: "say", agent: "b", to: "a", line: "2", text: "Milk?" },
      { tick: 3, kind: "wake", agent: "b", heardLines: ["1"], text: "Private marker\nAnna " + (band === "partial" ? "(partly heard) " : "") + "said: “" + quote + "”" },
      { tick: 3, kind: "say", agent: "b", to: "a", line: "3", text: "Got it." },
      { tick: 3, kind: "decided", agent: "b", outcome: "acted" },
      { tick: 4, kind: "say", agent: "a", to: "b", line: "4", text: "No milk today." },
      { tick: 6, kind: "say", agent: "b", line: "5", text: "Bye." },
    ];
    const trace = buildBehaviorTrace({ durationSec: 15, simSecondsPerTick: 1, worldEvents: rows.map(e => ({ ...room, ...e })) });
    return observerTimeline(trace).minutes[0]?.events ?? [];
  };
  const events = hear();
  expect(events.find(e => e.text.includes("Got it."))?.received)
    .toEqual([{ clock: "00:00:00", agent: "a", text: "Just coffee.", partial: false }]);
  expect(events.find(e => e.text.includes("Bye."))?.received).toBeUndefined();
  expect(JSON.stringify(events)).not.toContain("Private marker");
  const got = (...args: Parameters<typeof hear>) => hear(...args).find(e => e.text.includes("Got it."))?.received;
  expect(got("partial", "... coffee.", "... coffee.")).toMatchObject([{ text: "... coffee.", partial: true }]);
  expect(got("partial", "... coffee.", "Just coffee.")).toEqual([]);
  expect(got("clear", "", "Different.")).toEqual([]);
  expect(got("clear", "", "Just coffee.", 8)).toEqual([]);
});

it("counts a minute with multiple contradictions once and excludes unobserved minutes, even past midnight", () => {
  const row = { kind: "leave-item", agent: "p", place: "flat", spot: "doorway", item: "milk" };
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 125, worldEvents: [
    { kind: "arrive", agent: "p", place: "flat", tick: 0, minute: 1439 },
    { ...row, tick: 62 }, { ...row, tick: 66 }, { ...row, tick: 120 },
  ] });
  trace.body = { frames: 124, spans: [{ agent: "p", begin: 0, end: 124, place: "flat", room: "kitchen",
    sleeping: false, taskId: "", activity: "" }] };
  const result = observerTimeline(trace);
  expect(result.summary).toMatchObject({ bodyErrors: 3, bodyMinutes: { affected: 1, complete: 2 } });
  expect(result.minutes.map(m => m.bodyConflicts.map(e => e.clock))).toEqual([[], ["00:00:02", "00:00:06"], ["00:01:00"]]);
});

it("shows real transfers once with both participants, including a deposit with no tool response", () => {
  const base = { place: "flat", room: "living room", agent: "p", item: "coffee", spot: "doorway" };
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 40, worldEvents: [
    { ...base, tick: 0, kind: "leave-item", transferId: "d" },
    { ...base, tick: 5, kind: "take", transferId: "d" },
    { ...base, tick: 5, kind: "verb", verb: "take", params: { item: "coffee" }, result: "Redundant receipt", ok: true },
    { ...base, tick: 5, kind: "hand", to: "q", transferId: "h" },
    { ...base, tick: 5, kind: "verb", verb: "hand", params: { item: "coffee", to: "@nick" }, result: "You hold out coffee.", ok: true },
    { ...base, tick: 12, agent: "q", kind: "take", from: "p", transferId: "h" },
    { ...base, tick: 12, agent: "q", kind: "verb", verb: "take", params: { item: "milk" }, result: "You cannot.", ok: false },
  ] });
  const events = observerTimeline(trace).minutes[0]?.events ?? [];
  expect(events.map(e => e.text)).toEqual([expect.stringContaining("puts down coffee"), expect.stringContaining("picks up coffee"),
    expect.stringContaining("offers coffee to q"), expect.stringContaining("takes coffee from p"), expect.stringContaining("milk")]);
  expect(events[2]?.participants).toEqual(["p", "q"]);
  expect(events[3]?.participants).toEqual(["q", "p"]);
});

it("links one speaker's close starts across minutes without treating them as an impossible gap", () => {
  const start = (tick: number, agent: string, text: string) => ({ tick, agent, text, kind: "say", place: "park" });
  const sample = (step: number, tick: number, phrase: string) => {
    const t = buildBehaviorTrace({ simSecondsPerTick: step, durationSec: 180, worldEvents: [
      { tick: 0, agent: "p", kind: "arrive", place: "park" },
      start(59, "p", phrase), start(59, "q", "Hi!"), start(tick, "p", "What?"),
    ] });
    return observerTimeline(t).pairs.filter(r => r.label.includes("began speaking again"));
  };
  const five = "Wait, did we get milk?";
  expect(sample(1, 60, five)).toMatchObject([{ first: { index: 0 }, last: { index: 1 } }]);
  expect(sample(1, 60, "Did we get milk?")).toEqual([]);
  expect(sample(1, 61, five)).toEqual([]);
  expect(sample(2, 59, five)).toEqual([]);
});

it("a repeated frame cannot replace a different missing frame in the same minute", () => {
  const person = { agent: "a", room: "kitchen", place: "flat", sleeping: false, taskId: "", activity: "read" };
  const initial = { ...person, begin: 0, end: 20 };
  const overlapping = { ...person, begin: 10, end: 30, activity: "wash" };
  const last = { ...person, begin: 40, end: 65 };
  for (const spans of [[initial, overlapping, last], [last, overlapping, initial]]) {
    const input = buildBehaviorTrace({ worldEvents: [], durationSec: 65, simSecondsPerTick: 1, body: { frames: 65, spans } });
    const timeline = observerTimeline(input);
    expect(timeline.summary.bodyMinutes).toEqual({ complete: 1, affected: 0 });
    expect(timeline.minutes[0]?.actors[0]).toMatchObject({ observed: 40, busy: 40 });
    expect(timeline.minutes[1]?.actors[0]).toMatchObject({ observed: 5, busy: 5 });
    expect(timeline.minutes[0]?.events.map(e => e.text).join(" ")).toContain("00:00:20 [flat/kitchen] *a seen after gap, wash*");
    expect(input.body?.spans).toEqual(spans);
  }
});

it("keeps a person with no body samples in the denominator even when the only evidence is a draft", () => {
  const present = { begin: 0, end: 60, agent: "a", room: "kitchen", place: "flat", sleeping: false, taskId: "", activity: "" };
  const timeline = observerTimeline(buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1, body: { frames: 60, spans: [present] },
    worldEvents: [{ kind: "phone-draft", agent: "b", to: "c", tick: 58, messageId: "m", characters: 15, durationSec: 5, typingWpm: 36 }] }));
  expect(timeline.cast).toEqual(["a", "b"]);
  expect(timeline.minutes[0]?.actors.map(p => p.observed)).toEqual([60, 0]);
  expect(timeline.summary.bodyMinutes.complete).toBe(0);
});

it("compares like command results, including reads and waits but excluding their separate effects", () => {
  const verb = { kind: "verb", agent: "a", place: "shop", tick: 1 };
  const t = buildBehaviorTrace({ durationSec: 60, simSecondsPerTick: 1, worldEvents: [
    { ...verb, verb: "read", ok: false, result: "No such source within reach." },
    { ...verb, verb: "wait", ok: true }, { ...verb, verb: "use", ok: true },
    { ...verb, kind: "pick", item: "flour" }, { ...verb, verb: "go", result: "You are there." },
  ] });
  const c = observerTimeline(t).summary.continuity;
  expect(c.commands).toEqual({ explicit: { total: 3, refused: 1 }, inferred: { total: 1, refused: 0 } });
  expect(c.phrases).toMatchObject({ eligible: 0, opportunities: 0, hits: 0 });
  expect(c.work).toMatchObject({ periods: 0, known: 0, withRoutine: 0 });
});
