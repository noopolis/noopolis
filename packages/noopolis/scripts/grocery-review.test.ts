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

it("can blind readers to a product mentioned before an itemized bill, even when the item is never purchased", () => {
  const agent = "buyer", place = "shop", action = "pay basket in cash", label = "milk";
  const text = "Grab some bread, please.";
  const trace = buildBehaviorTrace({ durationSec: 30, simSecondsPerTick: 1, worldEvents: [
    { tick: 1, kind: "say", line: "1", agent: "friend", to: agent, text },
    { tick: 2, kind: "heard", agent, line: "1", as: "Pat", band: "clear", text },
    { tick: 3, kind: "wake", agent, heardLines: ["1"], text: "Private. Pat said: “" + text + "”" },
    { tick: 4, kind: "pick", agent, item: label, price: 8 },
    { tick: 5, kind: "bank", agent, action, payment: "one", sum: 8, from: "cash", party: "place:shop", basketVersion: 1,
      item: label, goods: [{ label, count: 1, reserved: false, unitPrice: 8 }] },
    { tick: 5, kind: "verb", agent, verb: "use", params: { thing: "checkout till", action }, ok: true, result: "Paid $8 in cash. You now hold: milk." },
    { tick: 6, kind: "say", line: "2", agent: "friend", to: agent, text: "Buy rice." },
    { tick: 7, kind: "heard", agent, line: "2", as: "Pat", band: "clear", text: "Buy rice." },
    { tick: 8, kind: "wake", agent, heardLines: ["2"], text: "Pat said: “Buy rice.”" },
  ].map(e => ({ ...e, place })) });
  const audit = auditBehavior(trace);
  expect(groceryClips(trace, audit, "hidden")).toEqual([]);
  const clips = groceryClips(trace, audit, "hidden", true);
  expect(clips.map(c => c.text)).toEqual(["bread | TARGET friend to buyer “Grab some bread, please.”"]);
  expect(clips[0]?.event).toMatchObject({ product: "bread", flagged: true });
});
