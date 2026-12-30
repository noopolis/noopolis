import { expect, it } from "vitest";
import { textArtifact, visibleText } from "./visible-text.ts";

it("flags damaged or serialized output even when the decision and first word are valid", () => {
  for (const text of ["Can \\", "Hey \\ \n", "\\", "Can \uFFFD", "\ud800", "\u200d\t", " ",
    "<tool_call>foo", "Hi<|eot_id|>", '{"name":"wait","arguments":{}}', '{"parameters":{},"name":"say"}'])
    expect(textArtifact(text), text).not.toBeNull();
});

it("leaves hesitation, paths, gestures, emoji and ordinary quoted language alone", () => {
  for (const text of ["Can", "Yeah?", "…", "Oh, uh—", "Mm.", "I can’t", "l\\r", "C:\\Temp\\", "\\o/", "🧑‍💻", "¿Qué?", "(laughs)",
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
