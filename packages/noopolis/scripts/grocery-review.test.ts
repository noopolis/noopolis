import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { groceryClips, groceryVotes } from "./grocery-review.ts";

it("deduplicates the same mention across purchases and hides the buyer's future answer", () => {
  const words = "Lentils if you find any.", name = "Pat";
  const buy = { agent: "b", kind: "bank", action: "pay basket by debit card", goods: [{ label: "lentils", count: 1 }] };
  const trace = buildBehaviorTrace({ durationSec: 120, simSecondsPerTick: 1, worldEvents: [
    { tick: 1, kind: "say", line: "1", agent: "b", to: "p", text: "Need anything?", estimatedSpeechSec: 1 },
    { tick: 2, kind: "say", line: "2", agent: "x", to: "b", text: "Unrelated", estimatedSpeechSec: 1 },
    { tick: 5, kind: "say", line: "3", agent: "p", to: "b", text: words, estimatedSpeechSec: 1 },
    { tick: 6, kind: "heard", line: "3", agent: "b", as: name, band: "clear", text: words },
    { tick: 6, kind: "say", line: "4", agent: "b", to: "p", text: "Future", estimatedSpeechSec: 1 },
    { tick: 7, kind: "wake", agent: "b", heardLines: ["3"], text: "Private. " + name + " said: “" + words + "”" },
    { tick: 10, ...buy }, { tick: 15, ...buy },
  ].map(r => ({ place: "flat", ...r })) });
  const audit = auditBehavior(trace);
  expect(audit.review.groceryMentions).toHaveLength(2);
  const clips = groceryClips(trace, audit, "secret");
  expect(clips.map(x => x.text)).toEqual(["lentils | b “Need anything?” • TARGET p to b “Lentils if you find any.”"]);
});

it("preserves disagreements, ambiguity and chronological ID order", () => {
  const key = ["mentioned", "mentioned", "declined", "requested", "mentioned"].map((stance, i) => ({ stance, id: i + 1 }));
  expect(groceryVotes(key, "roD RU", "ruDRU")).toMatchObject({ cases: 5, groups: {
    mentioned: { RR: [1], mixed: [2], UU: [5] }, declined: { DD: [3] }, requested: { RR: [4] },
  } });
  expect(() => groceryVotes(key.reverse(), "RUDRU", "RUDRU")).toThrow();
  expect(() => groceryVotes(key, "RDRU", "RUDRU")).toThrow();
  expect(() => groceryVotes(key, "RXDRU", "RUDRU")).toThrow();
});
