import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { severalSpeakers } from "./several-speakers.ts";

const phrase = "Could you open the window a little more?";
const second = "Have you got any plans for tomorrow?";
const one = { speaker: "pat", start: 0, room: "flat", text: phrase };
const two = { ...one, start: 120, speaker: "sam", text: "Well. " + phrase };
const three = { ...one, start: 300, speaker: "lee" };

it("counts a shared six-word sequence once per later line only if it belongs to at least three voices", () => {
  const found = severalSpeakers([one, two, { ...two, start: 135 }, three]);
  expect(found).toMatchObject({ eligible: 4, opportunities: 1, rows: [{ next: three }] });
  expect(found.rows[0]?.sources.map(r => r.line.speaker)).toEqual(["pat", "sam", "sam"]);
  const joined = severalSpeakers([one, { ...two, text: second }, { ...three, text: phrase + " " + second }]);
  expect(joined).toMatchObject({ opportunities: 1, rows: [] });
  expect(severalSpeakers([one, { ...two, speaker: "pat" }, three]).opportunities).toBe(0);
  expect(severalSpeakers([one, two, { ...three, speaker: "sam" }]).opportunities).toBe(0);
});

it("keeps different places, simultaneous latest starts, short lines and the 301st second out of the opportunities", () => {
  for (const change of [{ start: 301 }, { start: 120 }, { room: "elsewhere" }, { room: "" }, { text: "one two three four five" }])
    expect(severalSpeakers([one, two, { ...three, ...change }])).toMatchObject({ opportunities: 0, rows: [] });
  expect(() => severalSpeakers([three, two])).toThrow();
  expect(severalSpeakers([one, { ...two, start: 0 }, three]).rows).toHaveLength(1);
});

it("attributes the shared words across rooms separately from verified access and omits the words from the diagnostic", () => {
  const at = (tick: number, kind: string, agent: string, extra = {}) => ({ tick, agent, kind, room: "kitchen", place: "flat", ...extra });
  const first = at(0, "say", "pat", { text: phrase, line: "a" });
  const next = at(30, "say", "sam", { text: phrase, line: "b" });
  const last = at(140, "say", "lee", { text: phrase, line: "c", room: "bedroom" });
  const trace = buildBehaviorTrace({ durationSec: 200, simSecondsPerTick: 1, worldEvents: [
    first, at(3, "heard", "lee", { line: "a", as: "Pat", text: phrase, band: "clear" }),
    at(5, "wake", "lee", { heardLines: ["a"], text: "Pat said: “" + phrase + "”" }), next, last,
  ] });
  const report = auditBehavior(trace).conversation.sharedWording.several;
  expect(report.summary).toMatchObject({ eligible: 3, opportunities: 1, hits: 1, shown: 1, identical: 1 });
  expect(report.rows).toMatchObject([{ earlier: 0, t: 140, agent: "lee", voices: 3, access: ["pat"], whole: ["pat"] }]);
  expect(JSON.stringify(report)).not.toContain(phrase);
  const detail = observerTimeline(trace);
  expect(detail.summary.continuity.several).toEqual(report.summary);
  expect(detail.pairs.some(p => p.label.includes("3 speakers"))).toBe(true);
  const source = trace.speech[0];
  if (!source) throw Error("missing line");
  trace.speech.push({ ...source, t: 160 });
  expect(auditBehavior(trace).conversation.sharedWording.several.summary.shown).toBe(0);
});

it("checks a clearly received shared ending even when the first six words were never heard", () => {
  const text = "Well, hang on. " + phrase;
  const at = (tick: number, kind: string, agent: string, extra = {}) => ({ tick, kind, agent, room: "den", place: "home", ...extra });
  const trace = buildBehaviorTrace({ durationSec: 200, simSecondsPerTick: 1, worldEvents: [
    at(0, "say", "a", { line: "a", text }), at(12, "say", "b", { line: "b", text }),
    at(80, "say", "b", { line: "c", text: phrase }), at(84, "heard", "c", { line: "c", as: "Ben", text: phrase, band: "clear" }),
    at(85, "wake", "c", { heardLines: ["c"], text: "Ben said: “" + phrase + "”" }), at(150, "say", "c", { line: "d", text }),
  ] });
  const report = auditBehavior(trace).conversation.sharedWording.several;
  expect(report.summary).toMatchObject({ hits: 1, identical: 1, shown: 1, clearMatch: 0 });
  expect(report.rows).toMatchObject([{ voices: 3, access: ["b"], whole: [] }]);
});
