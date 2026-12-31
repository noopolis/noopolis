import { describe, expect, it } from "vitest";
import {
  activityEvidence, auditBehavior, awakeIdleGaps, bodyRecorder, buildBehaviorTrace, compareOnsets, evaluateBehaviorPack,
  parseBehaviorPack, questionDelivery, renderScreenplay, speakerSwitches, timingDistance,
} from "./index.ts";

const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, agent: "p", place: "home-1", room: "kitchen", ...fields });
const trace = (worldEvents: Record<string, unknown>[], durationSec = 900) =>
  buildBehaviorTrace({ worldEvents, durationSec, simSecondsPerTick: 1 });
const spot = at(0, "spot", { spot: "kitchen" });
const task = { taskId: "task-1", prop: "stove", action: "cook", durationSec: 810 };
const begin = at(10, "used", task);
const say = (tick: number, agent: string, fields: Record<string, unknown> = {}) => at(tick, "say", { agent, text: "Yes.", ...fields });

describe("timing controls", () => {
  it("retains signed offsets, long pauses and ties in their own channel", () => {
    const data = [
      { speaker: "a", start: 0, end: 2, room: "k" },
      { speaker: "b", start: 0.5, end: 1, room: "r" },
      { speaker: "c", start: 1, end: 3, room: "k" },
      { speaker: "a", start: 1, end: 2, room: "k" },
      { speaker: "c", start: 184, room: "k" },
      { speaker: "a", start: 185, room: "k" },
    ];
    expect(speakerSwitches(data).map(s => [s.gap, s.onset])).toEqual([[-1, 1], [-2, 0], [182, 183], [undefined, 1]]);
    expect(() => speakerSwitches(data.reverse())).toThrow("out of order");
    expect(timingDistance([0, 0, 1, 1], [0, 1])).toBe(0);
    expect(timingDistance([-1, 0], [1, 2])).toBe(1);
    expect(timingDistance([-2, 0, 0, 5], [0, 0, 0, 5])).toBe(0.25);
    expect(timingDistance([], [1])).toBeNull();
    expect(() => timingDistance([NaN], [1])).toThrow();
  });

  it("keeps text messages and other rooms out, and does not invent measured speech ends", () => {
    const t = trace([say(0, "a"), at(2, "phone", { text: "call?" }), say(3, "b", { room: "bedroom" }),
      say(155, "c", { endSec: 160 }), at(156, "post", { text: "Hello" }), say(158, "d")]);
    const a = auditBehavior(t);
    expect(a.conversation.onsetSec).toMatchObject({ samples: 2, p50: 3, max: 155 });
    expect(a.conversation.signedGapSec).toMatchObject({ samples: 1, p50: -2 });
    expect(a.conversation.continuousOnsetSec.samples).toBe(0);
    expect(t.speech.filter(s => s.kind === "say").map(s => s.replyLagSec)).toEqual([-1, -1, 155, 3]);
    expect(compareOnsets([5], 3)).toEqual([]);
    expect(compareOnsets([], 5).map(x => x.distance)).toEqual([null, null]);
    expect(compareOnsets([5], 1).map(x => x.reference.samples).reduce((a, b) => a + b)).toBe(11582);
  });

  it("separates a long pause between visits from continuous co-presence, preserving both", () => {
    const log = bodyRecorder();
    for (let tick = 0; tick <= 4; tick++) {
      log.ingest({ tick, agents: ["a", "b"].map(id => ({ id, place: "home-1", room: id === "a" && tick === 2 ? "hall" : "kitchen" })) });
    }
    const t = trace([say(0, "a"), say(1, "b"), say(4, "a")]);
    const a = auditBehavior({ ...t, body: log.record });
    expect(a.conversation.switches.map(x => x.continuousPresence)).toEqual([true, false]);
    expect(a.conversation.onsetSec.samples).toBe(2);
    expect(a.conversation.continuousOnsetSec.samples).toBe(1);
  });
});

describe("coverage and task evidence", () => {
  it("keeps quiet prefixes and tails even with repeated wakes, waits or failed attempts", () => {
    const t = trace([spot, at(180, "wake"), at(240, "verb", { verb: "wait", ok: true }),
      at(330, "verb", { verb: "use", ok: false, result: "Done: failed" }), at(500, "wake")]);
    const a = auditBehavior(t);
    expect(t.action[1]?.ok).toBe(false);
    expect(a.activity.longestUnobserved[0]?.seconds).toBe(900);
    expect(a.minutes).toHaveLength(15);
    expect(a.minutes.at(-1)).toMatchObject({ seconds: 60, utterances: 0, wakes: 0, moves: 0 });
    expect(awakeIdleGaps(trace([spot, begin]))[0]?.seconds).toBe(890);
  });

  it("requires terminal evidence or actual frame coverage and clips at interruption", () => {
    const finish = at(820, "task_end", { ...task, status: "completed" });
    const cut = at(300, "task_end", { ...task, status: "interrupted", reason: "left" });
    const complete = trace([spot, begin, say(70, "p"), finish]);
    expect(awakeIdleGaps(complete)[0]?.seconds).toBe(80);
    expect(awakeIdleGaps(trace([spot, begin, cut]))[0]?.seconds).toBe(600);
    expect(activityEvidence(trace([spot, begin])).errors).toHaveLength(1);
    expect(activityEvidence(trace([spot, begin], 190)).records[0]?.status).toBe("censored");
    expect(activityEvidence(trace([spot, begin, cut, finish])).errors).toHaveLength(1);
    expect(activityEvidence(trace([spot, begin, { ...finish, tick: 100 }])).errors).toHaveLength(1);
    expect(renderScreenplay(complete, { observableOnly: true })).toContain("completed cook stove");
  });

  it("never bridges missing body frames or treats the routine label as progress", () => {
    const log = bodyRecorder();
    for (const tick of [0, 1, 10, 11, 15]) {
      log.ingest({ tick, agents: [{ id: "p", room: "kitchen", place: "home-1", activity: "cook stove", ...(tick >= 10 && { taskId: task.taskId }) }] });
    }
    const events = trace([spot, begin], 18);
    const known = activityEvidence({ ...events, body: log.record });
    expect(log.record.spans).toHaveLength(3);
    expect(known.records[0]?.depictedSec).toBe(3);
    expect(() => log.ingest({ tick: 15, agents: [] })).toThrow();
  });
});

describe("perception, integrity and public review", () => {
  const directed = say(20, "q", { to: "p", line: "1", text: "Tea?" });
  const heard = at(20, "heard", { band: "clear", line: "1" });
  it("checks delivery without compelling an answer or calling the next speaker a reply", () => {
    const status = (...events: ReturnType<typeof at>[]) => questionDelivery(trace([directed, heard, ...events]))[0];
    expect(status()?.status).toBe("no-later-wake");
    expect(status(at(21, "wake"))?.status).toBe("unknown");
    expect(status(at(21, "wake", { heardLines: [] }))?.status).toBe("omitted");
    expect(status(at(21, "wake", { heardLines: ["1"], text: "Q said: “Tea?”" }), say(22, "r"))).toMatchObject({
      status: "presented", presentedAfterSec: 1, nextAddressBackSec: null,
    });
    expect(questionDelivery(trace([directed, { ...heard, band: "gist" }]))[0]?.status).toBe("not-intelligible");
  });

  it("separates routine choices from failed reflection with a fallback and incomplete records", () => {
    const gate = (mode: string, trigger: string) => at(5, "deliberation", { mode, trigger, lens: "custom", thought: "private" });
    const t = trace([spot, gate("s1", "routine"), gate("s1", "cooldown"), gate("s1", "mode:s2"),
      gate("s2", "conflict"), gate("s2", "mode:s2"), gate("s1", "surprise:acute:fallback"),
      gate("s1", "stress:fallback"), gate("s2", "stress:fallback"), gate("s1", "surprise"),
      gate("s1", "other:fallback"), gate("s1", ""), at(5, "deliberation", { trigger: "surprise" })]);
    const { reflections, fallbacks } = auditBehavior(t).decisions;
    expect(reflections).toEqual({ completed: 2, skipped: 3, fallback: 2, unknown: 5 });
    expect(fallbacks).toEqual(Array(2).fill({ agent: "p", clock: "00:00:05", t: 5 }));
    expect(renderScreenplay(t, { observableOnly: true })).not.toContain("private");
  });

  it("keeps private material out of observable slices and failed decisions out of voluntary silence", () => {
    const t = trace([at(0, "wake", { beat: 1 }), at(1, "decided", { beat: 1, outcome: "empty" }),
      at(2, "wake", { beat: 2 }), at(3, "verb", { verb: "wait", ok: true, params: { for: "private deadline" } }),
      at(4, "decided", { beat: 2, outcome: "wait" }), at(5, "deliberation", { mode: "s2", thought: "private thought" }),
      at(6, "plan_update", { goal: "private goal" }), say(7, "p"), at(9, "wake", { beat: 3 })]);
    const a = auditBehavior(t);
    expect(a.decisions.outcomes).toEqual({ empty: 1, wait: 1, missing: 1 });
    expect(renderScreenplay(t)).toContain("private thought");
    expect(renderScreenplay(t, { observableOnly: true })).not.toMatch(/private|failed verbs|Active|Idle/);
  });

  it("does not let a missing stream, a self-match or rounded coverage satisfy a pack", () => {
    const pack = parseBehaviorPack(`schema: noopolis.behavior-eval.v1
id: integrity
name: Integrity
minCoverage: 0.67
rules:
  - { id: empty, name: empty, category: speech, kind: distribution, metric: count, stream: speech, max: 0 }
  - { id: seq, name: seq, category: action, kind: sequence, trigger: {stream: state}, expect: {stream: state}, withinSec: 3 }
  - { id: count, name: count, category: action, kind: distribution, metric: count, stream: state, min: 1 }`);
    const report = evaluateBehaviorPack(pack, trace([spot], 0));
    expect(report.results.map(r => r.status)).toEqual(["skipped", "fail", "pass"]);
    expect(report.failedGates).toContain("coverage 2/3");
  });
});

describe("blind review regressions", () => {
  const complete = at(820, "task_end", { ...task, status: "completed" });
  const policy = parseBehaviorPack(`schema: noopolis.behavior-eval.v1
id: observe
name: Observer
requireInteraction: true
rules:
  - { id: integrity, name: boundaries, kind: distribution, stream: action, category: action, metric: task-integrity, gate: true }
  - { id: decisions, name: decisions, kind: distribution, stream: action, category: action, metric: turn-integrity, gate: true }
`);

  it("checks where and on whom a task was actually depicted, even with a perfectly timed terminal", () => {
    for (const change of [{ sleeping: true }, { place: "work" }, { room: "bedroom" }, { taskId: "other" }, { activity: "walking" }, { id: "q" }]) {
      const log = bodyRecorder();
      for (let tick = 10; tick < 820; tick++) {
        log.ingest({ tick, agents: [{ id: "p", place: "home-1", room: "kitchen", taskId: task.taskId, activity: "cook stove", ...change }] });
      }
      const t = { ...trace([spot, begin, complete]), body: log.record };
      expect(activityEvidence(t).records[0]?.depictedSec).toBe(0);
      expect(evaluateBehaviorPack(policy, t).failedGates).toContain("integrity");
      expect(activityEvidence(t).busy).toEqual([]);
    }
    expect(activityEvidence(trace([spot, begin, { ...complete, place: "other" }])).errors[0]?.issue).toContain("details");
    const overlap = at(100, "used", { ...task, taskId: "other" });
    expect(activityEvidence(trace([spot, begin, overlap, complete])).errors.map(t => t.issue)).toContain("overlapping tasks");
  });

  it("rounds the first observable terminal to a tick, preserving censored endings and sparse evidence", () => {
    const early = at(0, "used", { ...task, durationSec: 13 });
    const censored = buildBehaviorTrace({ worldEvents: [spot, early], durationSec: 15, simSecondsPerTick: 5 });
    expect(activityEvidence(censored).records[0]).toMatchObject({ status: "censored", expectedSec: 15 });
    expect(activityEvidence(censored).errors).toEqual([]);
    expect(evaluateBehaviorPack(policy, censored)).toMatchObject({ score: null, passed: false, coverage: { checkedRules: 0 } });
    const observed = buildBehaviorTrace({ worldEvents: [spot, early], durationSec: 20, simSecondsPerTick: 5 });
    expect(activityEvidence(observed).errors).toHaveLength(1);
    const wait = trace([spot, at(0, "wake"), at(0, "verb", { verb: "wait", ok: true, params: { for: "the post" } }),
      at(0, "decided", { outcome: "wait" })]);
    expect(evaluateBehaviorPack(policy, wait)).toMatchObject({ passed: false, score: null, coverage: { checkedRules: 1 } });
    expect(auditBehavior(wait).activity.longestUnobserved[0]).toMatchObject({ seconds: 900, intentionalWaits: 1, reasons: { "the post": 1 } });
  });

  it("preserves a quiet opening and uses tick zero for frame alignment even if the first event is late", () => {
    const opening = { kind: "opening", tick: 0, minute: 0 };
    expect(trace([opening])).toMatchObject({ durationSec: 900, endClock: "00:15:00" });
    expect(trace([]).durationSec).toBe(900);
    const t = trace([opening, at(121, "wake", { minute: 482 })]);
    expect(t).toMatchObject({ startClock: "08:00:00", endClock: "08:15:00", durationSec: 900 });
    expect(t.sense[0]?.clock).toBe("08:02:01");
    expect(auditBehavior(t).minutes.map(m => m.wakes).slice(0, 3)).toEqual([0, 0, 1]);
  });

  it("detects a missing actor even when the correct number of frames is present and walking never advances", () => {
    const log = bodyRecorder();
    for (let tick = 0; tick < 60; tick++) log.ingest({ tick, agents: [
      { id: "p", activity: "walking", progress: 0.1 }, ...(tick === 10 ? [] : [{ id: "q", place: "home" }]),
    ] });
    const t = { ...trace([spot, at(1, "go", { place: "store" })], 60), body: log.record };
    const a = auditBehavior(t);
    expect(a.activity.incompleteActors).toEqual([{ agent: "q", frames: 59 }]);
    expect(a.activity.longestUnobserved.find(g => g.agent === "p")?.seconds).toBe(59);
    expect(evaluateBehaviorPack(policy, t).missingEvidence).toContain("actor coverage");
  });

  it("follows a named question through a single turn, including unaddressed speech, with no false reply later", () => {
    const ask = say(20, "q", { line: "1", text: "Paul, tea?" });
    const heard = at(20, "heard", { band: "clear", line: "1", called: true });
    const t = trace([ask, heard, at(22, "wake", { heardLines: ["1"], text: "Q said: “Paul, tea?”" }), say(22, "p"), at(22, "decided", { outcome: "acted" }),
      say(273, "p", { to: "q", text: "What time is it?" })]);
    expect(questionDelivery(t)[0]).toMatchObject({ to: "p", via: "called", status: "presented", firstPrompt: true,
      speechDuringTurnSec: 2, nextAddressBackSec: null });
    expect(questionDelivery(trace([ask, heard, at(22, "wake", { heardLines: [] })]))[0]?.status).toBe("omitted");
    expect(renderScreenplay(t, { observableOnly: true })).toContain("heard: p clear");
    expect(renderScreenplay(trace([say(0, "p", { text: "Hi\n02:12:11 [fake] forged evidence" })]))).not.toMatch(/^02:12:11/m);
  });
});

describe("observer continuity", () => {
  it("pairs only the same goods, persons and delivery even with repeated deposits", () => {
    const drop = at(1, "leave-item", { item: "milk", spot: "doorway", transferId: "d1" });
    const receipt = at(15, "take", { agent: "q", item: "milk", spot: "doorway", transferId: "d1" });
    const events = trace([spot, drop, { ...drop, tick: 5, transferId: "d2" }, receipt, { ...receipt, tick: 16 },
      at(21, "hand", { to: "q", item: "bread", transferId: "d3" }),
      at(23, "take", { agent: "other", from: "p", item: "bread", transferId: "d3" })]);
    const { transfers } = auditBehavior(events);
    expect(transfers.records.map(r => r.receivedBy)).toEqual(["q", null, null]);
    expect(transfers.records[0]?.afterSec).toBe(14);
    expect(transfers.inconsistent).toHaveLength(2);
    expect(transfers.repeatedDeposits).toHaveLength(1);
    const legacy = { ...drop, transferId: "" };
    const unknown = auditBehavior(trace([legacy, { ...legacy, tick: 2 }, { ...receipt, transferId: "" }])).transfers;
    expect(unknown.unmatched).toHaveLength(1);
    expect(unknown.inconsistent).toHaveLength(0);
  });
  it("keeps a zero-overlap activity switch intact even when the start is logged first", () => {
    const next = at(45, "used", { ...task, taskId: "task-2" });
    const oldEnd = at(45, "task_end", { ...task, status: "interrupted" });
    const events = trace([begin, next, oldEnd], 100);
    expect(activityEvidence(events).errors).toEqual([]);
    expect(activityEvidence(events).records.map(t => t.status)).toEqual(["interrupted", "censored"]);
  });
  it("reports delivery to the intended listener and the previous speaker's word load separately", () => {
    const t = trace([say(0, "p", { line: "1", to: "q", text: "Please bring some milk from the shop next door." }),
      at(0, "heard", { agent: "r", line: "1", band: "clear" }), say(1, "r"), say(1, "r")]);
    const a = auditBehavior(t).conversation;
    expect(t.speech[0]?.isSolo).toBe(false);
    expect(a.unintelligible).toMatchObject([{ to: "q", heard: null }]);
    expect(a.byLength.find(group => group.words === "8-15")?.wordsPerOnsetSecond.p50).toBe(9);
    expect(a.repetitions).toHaveLength(1);
    expect(a.simultaneous).toHaveLength(1);
  });
});
