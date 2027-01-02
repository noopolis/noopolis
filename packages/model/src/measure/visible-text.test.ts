import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { textArtifact, visibleText } from "./visible-text.ts";

it("flags damaged or serialized output even when the decision and first word are valid", () => {
  for (const text of ["Can \\", "Hey \\ \n", "\\", "Can \uFFFD", "\ud800", "\u200d\t", " ",
    "<tool_call>foo", "Hi<|eot_id|>", '{"name":"wait","arguments":{}}', '{"parameters":{},"name":"say"}'])
    expect(textArtifact(text), text).not.toBeNull();
});

it("leaves hesitation, paths, gestures, emoji and ordinary quoted language alone", () => {
  for (const text of ["Can", "Yeah?", "…", "Oh, uh\u2014", "Mm.", "I can’t", "l\\r", "C:\\Temp\\", "\\o/", "🧑‍💻", "¿Qué?", "(laughs)",
    "Wait, what’s a tool_call?", "{Hi}", '{"name":"Anna"}', "{}", "{"])
    expect(textArtifact(text), text).toBeNull();
});

it("reports each channel once with a citation, excluding source words from the summary", () => {
  const line = { t: 5, clock: "00:00:05", agent: "a", text: "Private \\" };
  const report = visibleText([{ ...line, kind: "say", seq: 5 }, { ...line, kind: "phone" }, { ...line, kind: "post" },
    { ...line, kind: "say", text: "Sure" }]);
  expect(report.checked).toBe(4);
  expect(report.rows.map(r => [r.kind, r.seq])).toEqual([["say", 5], ["phone", null], ["post", null]]);
  expect(JSON.stringify(report)).not.toContain("Private");
});

it("does not silently discard blank outputs or count them as conversation", () => {
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 10, worldEvents: [
    { tick: 1, kind: "say", text: "" }, { tick: 2, kind: "post", text: "  " }, { tick: 3, kind: "phone" },
    { tick: 4, kind: "say", text: "\u200b" }, { tick: 5, kind: "say", text: "Mm..." },
    { tick: 6, kind: "verb", verb: "say", ok: false, result: "Say something: text is empty." },
  ].map(e => ({ ...e, agent: "a", place: "hall" })) });
  const audit = auditBehavior(trace);
  expect(trace.speech.map(s => s.text)).toEqual(["Mm..."]);
  expect(audit.conversation.utterances).toBe(1);
  expect(audit.review.visibleText).toMatchObject({ checked: 5, rows: [
    { t: 1, issue: "no visible text" }, { t: 2, issue: "no visible text" },
    { t: 3, issue: "missing output field" }, { t: 4, issue: "no visible text" },
  ] });
});
