import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline, type MeasureWorldEvent } from "./index.ts";
import { overlappingStarts } from "./speech-overlap.ts";
import { SPEECH_UNDERWAY } from "./shared-replies.ts";

const a = { speaker: "a", start: 1, end: 5, room: "main", words: 11 };
const b = { ...a, speaker: "b", start: 2, end: 6, words: 1 };
const c = { ...b, speaker: "c", start: 3, end: 7, words: 8 };

it("distinguishes a short interjection, competing long turns and simultaneous onsets", () => {
  expect(overlappingStarts([c, b, a])).toEqual({ starts: 3, long: 2, during: 2, briefDuring: 1, longDuring: 1, duringTwo: 1, longDuringTwo: 1 });
  expect(overlappingStarts([a, { ...b, speaker: "a" }, c])).toMatchObject({ during: 1, duringTwo: 0 });
  for (const other of [{ ...b, room: "other" }, { ...b, start: 5 }, { ...b, start: 1 }])
    expect(overlappingStarts([a, other]).during).toBe(0);
  expect(() => overlappingStarts([{ ...a, end: 0 }])).toThrow();
});

function testTrace(speakingLines: string[] | undefined, text = SPEECH_UNDERWAY, at = 2, say = 3) {
  const line = { kind: "say", text: "Did you put the book on the table?", place: "flat", room: "front" };
  const trace = buildBehaviorTrace({ durationSec: 20, simSecondsPerTick: 1, worldEvents: [
    { ...line, tick: 0, line: "a", agent: "ada", estimatedSpeechSec: 4 },
    { ...line, tick: 1, line: "b", agent: "ben", estimatedSpeechSec: 4 },
    { kind: "wake", tick: at, text, agent: "cleo", ...(speakingLines && { speakingLines }) },
    { ...line, tick: say, line: "c", agent: "cleo", estimatedSpeechSec: 3 },
  ] });
  return { trace, overlap: auditBehavior(trace).conversation.speechOverlap };
}

it("keeps earlier perception, onset estimates and unrecorded ends separate", () => {
  const { trace, overlap } = testTrace(["a", "b"]);
  expect(overlap.recorded).toEqual({ missing: 3, totals: null });
  expect(overlap.modeled.totals).toMatchObject({ starts: 3, during: 2, longDuringTwo: 1 });
  expect(overlap.cues).toMatchObject({ unknown: 2, totals: { starts: 1, longDuringTwo: 1 }, rows: [{ agent: "cleo", others: 2 }] });
  expect(observerTimeline(trace).pairs.some(p => p.label.includes("cue of ongoing speech"))).toBe(true);
  const late = testTrace(["a", "b"], SPEECH_UNDERWAY, 2, 6).overlap;
  expect(late.modeled.totals?.duringTwo).toBe(0);
  expect(late.cues.totals.duringTwo).toBe(1);
});

it("keeps missing, inconsistent, duplicate and expired cues out of known starts", () => {
  for (const r of [testTrace(undefined), testTrace(["a"], ""), testTrace(["a", "a"]), testTrace(["d"]),
    testTrace(["a"], SPEECH_UNDERWAY, 4, 5)]) expect(r.overlap.cues.unknown).toBe(3);
  expect(testTrace([], "Quiet").overlap.cues).toMatchObject({ unknown: 2, totals: { starts: 1, during: 0 } });
});

it("uses receipt order to separate an earlier question from a remark still underway at the prompt", () => {
  const said = { kind: "say", agent: "pat", place: "home", room: "kitchen" };
  const old = { line: "old", tick: 0, text: "What should we bake?" };
  const current = { tick: 5, line: "new", text: "How about cookies with raisins?" };
  const awake = { tick: 6, kind: "wake", agent: "jo", speakingLines: ["new"], heardLines: ["old"],
    text: SPEECH_UNDERWAY + " Pat said: “What should we bake?”" };
  const start = { ...said, tick: 8, line: "jo1", agent: "jo", text: "Cookies?" };
  const end = { kind: "heard", tick: 8, line: "new", band: "clear", agent: "jo", text: current.text };
  const run = (events: MeasureWorldEvent[], prompt = awake) => buildBehaviorTrace({ durationSec: 20, simSecondsPerTick: 1, worldEvents: [
    { ...said, ...old, estimatedSpeechSec: 3 }, { ...old, tick: 3, kind: "heard", as: "Pat", agent: "jo", band: "clear" },
    { ...said, ...current, estimatedSpeechSec: 3 }, { kind: "listening", tick: 5, agent: "jo", line: "new" }, prompt, ...events,
  ] });
  const check = (events: MeasureWorldEvent[], prompt = awake) => auditBehavior(run(events, prompt)).conversation.speechOverlap.delivery;
  expect(check([start, end])).toMatchObject({ rows: [{ earlier: 5, wake: 6, received: 8, t: 8, timing: "afterSpeech", earlierLines: ["old"] }],
    summary: { afterPrompt: 1, afterSpeech: 1, earlierPresented: 1 } });
  expect(check([end, start]).summary).toMatchObject({ afterPrompt: 1, afterSpeech: 0 });
  expect(check([start, end], { ...awake, text: SPEECH_UNDERWAY }).summary.earlierPresented).toBe(0);
  expect(check([start, { ...end, band: "gist" }]).summary.voiceOnly).toBe(1);
  expect(check([start]).summary.unknown).toBe(1);
  expect(check([start, end], { ...awake, heardLines: ["new"] }).summary.unknown).toBe(1);
  expect(observerTimeline(run([start, end])).pairs.some(p => p.label.includes("earlier line from the same person"))).toBe(true);
});
