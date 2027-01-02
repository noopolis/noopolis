import { buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import { audienceOptions, audienceSheets, scoreAudience } from "./audience-review.ts";

const sample = (name: string, model = "a", place = "road", lookback = 15) => audienceOptions(buildBehaviorTrace({
  simSecondsPerTick: 1, durationSec: 100, worldEvents: [
    { tick: 1, kind: "wake", agent: "b", text: "PRIVATE" },
    { tick: 2, kind: "phone", agent: "a", to: "b", text: "PRIVATE" },
    ...["gist", "clear", "partial", "gist", "unknown"].flatMap((band, i) => [
      { tick: 4 + i * 10, kind: "say", place, agent: "a", line: "x" + i, to: "b", text: "Hello there " + i },
      { tick: 4 + i * 10, kind: "heard", agent: "b", line: "x" + i, band,
        ...(band === "partial" && { text: "Hello ..." }) },
    ]),
  ],
}), name, model, lookback);

it("uses physical evidence and nearby talk with the same rows in both views, excluding other channels", () => {
  const { key, sheet } = audienceSheets(sample("one"), () => 0);
  expect(key.map(r => r.band)).toEqual(["voiceOnly", "clear", "partialOnly", "voiceOnly"]);
  const local = sheet(false, false);
  expect(local).not.toMatch(/PRIVATE|Hearing|gist|one\.json/u);
  expect(local.split("\n\n")[0]).toContain("Hello there 1");
  expect(local.split("\n\n")[0]).not.toContain("Hello there 2");
  expect(sheet(true, false).trim().split("\n\n").reverse().join("\n\n")).toBe(local.trim());
  expect(sheet(false, true)).toContain("b partial “Hello ...”");
  expect(sheet(false, true).replace(/\n +Hearing · .*/gu, "")).toEqual(local);
  expect(local.match(/^>> /gmu)).toHaveLength(key.length);
});

it("matches exactly on actor, place and model, prefers the same source and never reuses a control", () => {
  const others = (name: string, m?: string, p?: string) => sample(name, m, p).filter(s => s.band === "clear");
  const extra = [...others("place", "a", "park"), ...others("model", "b"), ...others("actor").map(x => ({ ...x, agent: "c" }))];
  const { key } = audienceSheets([...extra, ...others("other"), ...sample("one")], () => 0);
  expect(key.filter(x => x.band === "clear").map(x => x.source)).toEqual(["one", "other"]);
  expect(key.filter(x => x.band === "partialOnly")).toHaveLength(1);
});

it("scores by case number, keeps disagreement separate and rejects missing or fabricated answers", () => {
  const { key } = audienceSheets(sample("source"), () => 0);
  expect(scoreAudience(key, "PSUU", "P SUP")).toMatchObject({
    voiceOnly: { count: 2, plausible: [1], split: [4] }, clear: { strange: [2] }, partialOnly: { unclear: [3] },
  });
  for (const codes of ["PSU", "PSUX", "PSUUP"]) expect(() => scoreAudience(key, codes, "PSUU")).toThrow();
  expect(() => scoreAudience([...key].reverse(), "PSUU", "PSUU")).toThrow();
});

it("extends history while holding targets, matching and the following window fixed", () => {
  const long = audienceSheets(sample("one", "a", "road", 90), () => 0);
  const brief = audienceSheets(sample("one"), () => 0);
  expect(long.key.map(e => e.id)).toEqual(brief.key.map(e => e.id));
  const extended = long.sheet(false, false).trim().split("\n\n");
  const local = brief.sheet(false, false).trim().split("\n\n");
  expect(extended[0]).toEqual(local[0]);
  expect(extended.at(-1)).toContain("Hello there 0");
  expect(local.at(-1)).not.toContain("Hello there 0");
  expect(() => sample("one", "a", "road", -1)).toThrow();
});
