import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, inputWording, observerTimeline } from "./index.ts";

const words = "I will check the drawer for paper";
const phrase = "will check the drawer for paper";
const message = (content: string, role = "user") => ({ role, content });

it("counts the most frequent six-word run and whole mentions in the submitted message bodies", () => {
  const request = { messages: [message("Someone said " + words + ".\n" + phrase, "system"),
    message(words.toLowerCase() + "!\n" + phrase), message(phrase, "assistant"), message("Private feedback only.", "tool")],
    response_format: { ignored: phrase }, key: words };
  const metrics = inputWording(words, request);
  expect(metrics).toEqual({ words: 7, peak: 5, system: 2, conversation: 3, full: 2 });
  expect(JSON.stringify(metrics)).not.toMatch(/drawer|feedback/i);
  expect(inputWording("go go go go go go", { messages: [message("go go go go go go go go")] }))
    .toMatchObject({ peak: 3, full: 3 });
});

it("keeps masked spans, separate messages and missing evidence distinct", () => {
  const gaps = ["I will check ... the drawer for paper", "I will check … the drawer for paper", "I will check\nthe drawer for paper"];
  expect(inputWording(words, { messages: [...gaps.map(g => message(g)), message("I will check"), message("the drawer for paper")] }))
    .toMatchObject({ peak: 0, full: 0 });
  for (const raw of [undefined, {}, { messages: [] }, { messages: [message(words), { role: "user", content: [] }] }])
    expect(inputWording(words, raw)).toBeUndefined();
  for (const spoken of [...gaps, "Short."]) expect(inputWording(spoken, { messages: [message(words)] })).toBeUndefined();
});

it("accepts counts for actual speech only, strips extras and keeps malformed or missing counts out of denominators", () => {
  const measured = { words: 7, peak: 5, system: 2, conversation: 3, full: 2, secret: "personal context" };
  const evidence = [measured, undefined, { ...measured, full: 6 }, { ...measured, peak: 1 }, { ...measured, words: 8 },
    { ...measured, full: -1 }, { ...measured, peak: Infinity }, { ...measured, conversation: "3" }];
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 100, worldEvents: [
    ...evidence.map((counts, tick) => ({ tick, kind: "say", agent: "a", text: words, inputWording: counts })),
    { tick: 19, kind: "phone", agent: "a", text: words, inputWording: measured },
    { tick: 20, kind: "say", agent: "a", text: "No." },
  ] });
  expect(trace.speech.filter(r => r.inputWording)).toHaveLength(1);
  const report = auditBehavior(trace).conversation.submittedSpeech;
  expect(report.summary).toMatchObject({ eligible: 8, observed: 1, missing: 7, repeated: 1, four: 1, whole: 1, inSystem: 1 });
  expect(observerTimeline(trace).summary.continuity.submittedSpeech).toEqual(report.summary);
  expect(JSON.stringify([trace, report])).not.toContain("personal context");
});
