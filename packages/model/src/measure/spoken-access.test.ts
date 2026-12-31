import { expect, test } from "vitest";
import { buildBehaviorTrace, decisionInputScreenplay, renderScreenplay } from "./index.ts";
import { spokenAccessRows } from "./spoken-access.ts";

type Event = Record<string, unknown>;
const bill = { tick: 15, kind: "say", agent: "mara", place: "flat", text: "Please pay the bill.", line: "L", estimatedSpeechSec: 3 };
const listening = { tick: 15, kind: "listening", agent: "julian", line: "L" };
const other = { tick: 17, kind: "say", agent: "julian", place: "flat", text: "Mate time?", line: "J" };
const receipt = { tick: 18, kind: "heard", agent: "julian", line: "L", as: "Mara", band: "clear" };
const wake = { tick: 18, kind: "wake", agent: "julian", heardLines: ["L"], text: "Private detail\nMara said: “Please pay the bill.”" };
const trace = (...worldEvents: Event[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 60 });
const ordinary = (t: ReturnType<typeof trace>) => renderScreenplay(t, { observableOnly: true });

test("a listener can be within earshot and start speaking before receiving the words", () => {
  const t = trace(bill, listening, other, receipt, wake, { ...wake, tick: 19 });
  const text = decisionInputScreenplay(t);
  const marker = "00:00:18 [decision input] julian was shown all of mara's 00:00:15 line";
  expect(text).toContain(marker);
  expect(text.indexOf("Mate time?")).toBeLessThan(text.indexOf(marker));
  expect(text).not.toContain("Private detail");
  expect(text.split("[decision input]")).toHaveLength(2);
  expect(text.split("\n").filter(s => !s.includes("[decision input]") && !s.startsWith("Decision input marks")).join("\n"))
    .toBe(ordinary(t));
});

test("the event order settles simultaneous lines, even for partial hearing", () => {
  const show = { ...wake, text: "Mara (partly heard) said: “Please ... bill.”" };
  const got = { ...receipt, band: "partial", text: "Please ... bill." };
  const same = { ...other, tick: 18 };
  for (const before of [true, false]) {
    const t = trace({ ...bill, line: "another" }, bill, listening, got, ...(before ? [show, same] : [same, show]));
    const text = decisionInputScreenplay(t);
    const marker = "julian was shown part of mara's 00:00:15 line (2 of 2)";
    expect(text).toContain(marker);
    expect(text.indexOf(marker) < text.indexOf("Mate time?")).toBe(before);
    expect(text).not.toContain("partly heard) said");
  }
});

test("do not invent access from a duplicate id, invalid receipt, voice alone, early input or private text", () => {
  for (const events of [
    [bill, bill, listening, receipt, wake], [bill, receipt, wake], [bill, listening, receipt],
    [bill, listening, { ...receipt, text: "Other" }, wake], [bill, listening, { ...receipt, band: "gist" }, wake],
    [bill, listening, wake, receipt], [bill, listening, { ...receipt, tick: 16 }, { ...wake, tick: 16 }],
    [bill, listening, receipt, { ...wake, text: "Private detail" }],
    [bill, listening, receipt, { ...wake, heardLines: [] }],
  ]) expect(spokenAccessRows(trace(...events))).toEqual([]);
});
