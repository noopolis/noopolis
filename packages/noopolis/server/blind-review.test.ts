import { expect, test } from "vitest";
import { buildBehaviorTrace } from "@noopolis/model";
import { blindFiles, clusteredTranscript, spokenTranscript, withoutSpeakers } from "./blind-review.ts";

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

test("a timing probe keeps endpoints, counts, order, content and the clock grid, including across midnight", () => {
  const trace = buildBehaviorTrace({ simSecondsPerTick: 2, durationSec: 120, worldEvents: [
    { tick: 0, kind: "arrive", minute: 1439, agent: "a", place: "h" },
    ...[1, 7, 9, 9, 30, 34, 39].map((tick, i) => ({
      tick, kind: "say", agent: i % 2 ? "a" : "b", text: "Line " + i, place: "h", room: "living room",
    })),
    { tick: 47, kind: "phone", agent: "a", to: "b", text: "private" },
  ] });
  const before = spokenTranscript(trace);
  const after = clusteredTranscript(trace);
  expect(spokenTranscript(trace)).toBe(before);
  const omitSeconds = (s: string) => s.replace(/^([0-9:]{6})\d\d /gmu, "$1 ");
  expect(omitSeconds(after)).toBe(omitSeconds(before));
  expect(after.match(/^\d\d:\d\d:\d\d/gmu)).toEqual([
    "23:59:02", "23:59:06", "23:59:18", "23:59:18", "00:00:00", "00:00:02", "00:00:18",
  ]);
  expect(after).not.toContain("private");
  expect(() => clusteredTranscript({ ...trace, speech: trace.speech.slice(0, 2) })).toThrow("No interior");
});

test("exclude whole exchanges including an earlier turn, with independent clocks at each place", () => {
  const say = (tick: number, place: string, agent: string, text: string, to?: string) =>
    ({ tick, place, agent, kind: "say", text, ...(to && { to }) });
  const trace = buildBehaviorTrace({ durationSec: 120, simSecondsPerTick: 1, worldEvents: [
    say(0, "market", "a", "Before."), say(2, "other", "b", "Parallel."), say(30, "market", "c", "Excluded."),
    say(60, "market", "a", "Replied."), say(91, "market", "a", "Later."),
    say(95, "school", "d", "Addressed.", "c"), say(96, "school", "e", "Also excluded."),
  ] });
  const result = withoutSpeakers(trace, ["c"]);
  expect(result).toMatchObject({ kept: 2, total: 7 });
  expect(result.text).toContain("Parallel.");
  expect(result.text).toContain("00:01:31");
  expect(result.text).not.toMatch(/Before|Excluded|Replied|Addressed|Also excluded/);
  expect(spokenTranscript(trace)).toContain("Excluded.");
  expect(() => withoutSpeakers(trace, ["ghost"])).toThrow("participants");
  expect(() => withoutSpeakers(trace, ["a", "b", "c"])).toThrow("remains");
});
