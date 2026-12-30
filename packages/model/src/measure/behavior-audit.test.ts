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
    expect(status(at(21, "wake", { heardLines: ["1"] }), say(22, "r"))).toMatchObject({
      status: "presented", presentedAfterSec: 1, nextAddressBackSec: null,
    });
    expect(questionDelivery(trace([directed, { ...heard, band: "gist" }]))[0]?.status).toBe("not-intelligible");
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
