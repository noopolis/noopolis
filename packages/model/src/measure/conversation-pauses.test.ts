import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, type BodySpan } from "./index.ts";

const at = (tick: number, kind: string, more: Record<string, unknown> = {}) =>
  ({ agent: "ada", place: "home", room: "kitchen", tick, kind, ...more });
const text = "I will just do the dishes now.";
const wake = at(5, "wake", { text: "private thoughts" });
const line = at(5, "say", { text, line: "a", estimatedSpeechSec: 5 });
const say = at(5, "verb", { verb: "say", ok: true });
const reply = (tick: number) => at(tick, "wake", { text: "private thoughts", timing: { source: "pause", delaySec: tick - 5, lateSec: 0 } });
const home = (durationSec: number, events: Record<string, unknown>[], span: Partial<BodySpan> = {}, step = 1) => {
  const trace = buildBehaviorTrace({ durationSec: durationSec * step, simSecondsPerTick: step, worldEvents: [
    at(0, "arrive"), ...events,
  ] });
  trace.households = [{ home: "home", members: ["ada"], children: [] }];
  trace.body = { frames: durationSec, spans: [{ agent: "ada", place: "home", room: "kitchen", taskId: "", activity: "", sleeping: false,
    begin: 0, end: durationSec, ...span }] };
  return trace;
};
const report = (events: Record<string, unknown>[], duration = 80, span: Partial<BodySpan> = {}) =>
  auditBehavior(home(duration, events, span)).review.conversationPauses;

it("counts a decision exactly 30 seconds after the estimated end and distinguishes an accepted action from a promise", () => {
  const events = [wake, line, say, reply(40), at(40, "verb", { verb: "use", ok: true })];
  const r = report(events, 80, { end: 40 });
  expect(r.rows).toMatchObject([{ earlier: 5, t: 40, seconds: 30, estimated: true, status: "prompt", choice: "physical" }]);
  expect(r.summary).toMatchObject({ speech: { windows: 1, prompted: 1, physical: 1 }, decisions: 1, physical: 1 });
  const detail = observerTimeline(home(80, events));
  expect(detail.summary.continuity.afterConversation).toEqual(r.summary);
  expect(detail.pairs.some(p => p.label.includes("30s after estimated end of speech"))).toBe(true);
  expect(JSON.stringify([r, detail])).not.toContain("private thoughts");
  const rejected = report([wake, line, say, reply(23), at(23, "verb", { verb: "use", ok: false })]);
  expect(rejected.rows[0]?.choice).toBe("refused");
  expect(rejected.summary).toMatchObject({ decisions: 1, other: 1, physical: 0 });
});

it("preserves quiet tails and the half-open right boundary even with no subsequent decision", () => {
  const events = [wake, line, say];
  expect(report(events, 41).summary.speech).toMatchObject({ windows: 1, prompted: 0 });
  expect(report(events, 40).summary).toMatchObject({ cutoff: 1, speech: { windows: 0 } });
  expect(report([...events, reply(41)]).rows[0]).toMatchObject({ status: "quiet", seconds: null });
  expect(report([...events, reply(33)], 80, { end: 32 }).summary.unverified).toBe(1);
  expect(report(events, 41, { end: 40 }).summary.unverified).toBe(1);
  expect(report([wake, { ...line, estimatedSpeechSec: undefined }, say]).summary.unverified).toBe(1);
  expect(report([wake, { ...line, endSec: 11 }, say, reply(41)]).rows[0]).toMatchObject({ status: "prompt", estimated: false, seconds: 30 });
});

it("counts a wait only after verified words and keeps requested waits and other work separate", () => {
  const speech = at(1, "say", { agent: "bob", text, line: "b" });
  const receipt = at(2, "heard", { line: "b", band: "clear", as: "Bob" });
  const listened = { ...wake, heardLines: ["b"], text: "Bob said: “" + text + "”" };
  const wait = at(5, "verb", { verb: "wait", ok: true });
  const quiet = [speech, receipt, listened, wait];
  expect(report(quiet).summary.listening).toMatchObject({ windows: 1, prompted: 0 });
  for (const input of [[speech, listened, wait], [speech, receipt, { ...listened, text: "wrong" }, wait],
    [speech, receipt, listened, { ...wait, params: { for: "Dad" } }], [speech, receipt, { ...listened, waitClock: "+60s" }, wait],
    [wake, line, say, wait], [wake, wake, line, say]]) expect(report(input).rows).toHaveLength(0);
  for (const frame of [{ taskId: "task" }, { advancing: true }, { stationary: true }, { sleeping: true }, { zone: "outside" }])
    expect(report(quiet, 80, frame).summary.unverified).toBe(1);
  const other = home(80, quiet);
  other.households = [];
  expect(auditBehavior(other).review.conversationPauses.rows).toHaveLength(0);
});

it("detects repeated speech after a signal and counts no new action on an ambiguous tick", () => {
  const newWake = at(25, "wake", { text: "private", timing: { source: "signal", lateSec: 0 } });
  const next = [{ ...line, tick: 25, line: "b", text: text.toLowerCase() }, { ...say, tick: 25 }];
  const events = [wake, line, say, newWake, ...next];
  expect(report(events).rows[0]).toMatchObject({ seconds: 15, source: "signal", identical: true, choice: "communication" });
  expect(report(events).summary.decisions).toBe(0);
  expect(report([...events, newWake]).rows[0]?.status).toBe("unverified");
  expect(report([wake, line, say, at(20, "spot"), newWake]).rows[0]?.status).toBe("unverified");
});

it("uses the actual tick interval and catches missing or overlapping body coverage across the cutoff", () => {
  for (const step of [1, 2, 3, 5, 10]) {
    for (const duration of [1, 5, 10, 15]) {
      const begin = 5 * step, limit = begin + duration + 30;
      const onset = { ...line, estimatedSpeechSec: duration };
      const tick = Math.floor(limit / step);
      const replay = (at: number, frames: number, last = frames, overlap = false) => {
        const trace = home(frames, [wake, onset, say, ...(at < frames ? [reply(at)] : [])], { end: last }, step);
        const body = trace.body?.spans[0];
        if (overlap && body) trace.body?.spans.push({ ...body, begin: 5, end: 6 });
        return auditBehavior(trace).review.conversationPauses.rows[0]?.status;
      };
      expect(replay(tick, tick + 3)).toBe("prompt");
      expect(replay(tick + 1, tick + 3)).toBe("quiet");
      expect(replay(tick + 3, tick)).toBe("cutoff");
      expect(replay(tick + 3, tick + 3, tick)).toBe("unverified");
      expect(replay(tick, tick + 3, tick + 3, true)).toBe("unverified");
    }
  }
  expect(report([wake, { ...line, spot: "doorway" }, say]).rows).toHaveLength(0);
});
