import { expect, test } from "vitest";
import { buildBehaviorTrace } from "@noopolis/model";
import { blindFiles, spokenTranscript } from "./blind-review.ts";

test("only the words spoken aloud and comparable metadata survive a dialogue review", () => {
  const trace = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 60, worldEvents: [
    { tick: 0, minute: 440, kind: "arrive", agent: "a", place: "home" },
    { tick: 2, kind: "say", line: "identifier", agent: "a", place: "home", to: "b", text: "Tea?\nWith milk?", estimatedSpeechSec: 7 },
    { tick: 2, kind: "heard", agent: "b", line: "identifier", text: "hidden", band: "clear" },
    { tick: 4, kind: "phone", agent: "a", to: "b", text: "secret message" },
    { tick: 5, kind: "post", agent: "a", text: "private network" },
    { tick: 8, kind: "wake", agent: "b", text: "secret prompt" },
    { tick: 10, kind: "say", agent: "b", place: "home", text: "Yes." },
  ] });
  const display = spokenTranscript(trace);
  expect(display).toContain("a to b  “Tea? With milk?”");
  expect(display).toContain("b  “Yes.”");
  expect(display.split("\n")).toHaveLength(4);
  expect(display).not.toMatch(/identifier|secret|hidden|private|clear|arrive/u);
  const quiet = spokenTranscript({ ...trace, speech: trace.speech.filter(s => s.kind !== "say") });
  expect(quiet).toContain("No speech starts recorded in this window.");
  expect(quiet).not.toMatch(/secret|private/u);
});

test("the second review sees exactly the first pair with names reversed", () => {
  const a = { source: "/baseline", text: "One" }, b = { source: "/trial", text: "Two" };
  for (const [first, second] of [[a, b], [b, a]] as const) {
    const ordered = [first, second];
    expect(blindFiles(ordered, true)).toEqual([
      { ...first, name: "first/A.txt" }, { ...second, name: "first/B.txt" },
      { ...second, name: "second/A.txt" }, { ...first, name: "second/B.txt" },
    ]);
    expect(blindFiles(ordered, false)).toEqual([{ ...first, name: "A.txt" }, { ...second, name: "B.txt" }]);
    expect(ordered[0]).toBe(first);
  }
  expect(() => blindFiles([a, b, a], true)).toThrow("exactly two");
});
