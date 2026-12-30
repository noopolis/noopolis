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

it("uses the original screening flag and keeps missing, mixed and uncertain labels out of the nonrequest count", () => {
  const key = [true, false, true, false, true, false, true].map((flagged, i) => ({ id: i + 1, stance: "mentioned", flagged }));
  expect(groceryVotes(key, "RRODDUU", "RRODOUR")).toMatchObject({ screening: {
    counts: { detected: 1, missed: 1, falseAlarms: 1, rejected: 1, disputed: 2, unclear: 1 },
    ids: { detected: [1], missed: [2], falseAlarms: [3], rejected: [4], disputed: [5, 7], unclear: [6] },
  } });
  expect(groceryVotes([{ id: 1, stance: "mentioned" }], "R", "R")).not.toHaveProperty("screening");
  expect(() => groceryVotes([{ id: 1, stance: "requested" }, key[1]], "RO", "RO")).toThrow();
  expect(() => groceryVotes([{ id: 1, stance: "mentioned", flagged: "false" }], "R", "R")).toThrow();
});

const reviewContext = (events: Record<string, unknown>[]) => {
  const trace = buildBehaviorTrace({ durationSec: 30, simSecondsPerTick: 1,
    worldEvents: [...events, { agent: "b", tick: 26, kind: "bank", action: "pay basket by debit card",
      goods: [{ label: "lentils", count: 1 }] }].map(e => ({ place: "flat", ...e })) });
  const audit = auditBehavior(trace);
  return { received: groceryClips(trace, audit, "private", false, true)[0],
    old: groceryClips(trace, audit, "private")[0] };
};

const offer = { tick: 1, kind: "say", line: "q", agent: "b", to: "p", text: "Want me to buy lentils?", estimatedSpeechSec: 1 };
const heard = { tick: 2, kind: "heard", line: "q", agent: "p", as: "Billy", band: "clear", text: offer.text };
const shown = { tick: 3, kind: "wake", agent: "p", heardLines: ["q"], text: "Private. Billy said: “Want me to buy lentils?”" };
const answer = [
  { tick: 8, kind: "say", line: "r", agent: "p", to: "b", text: "Lentils.", estimatedSpeechSec: 1 },
  { tick: 9, kind: "heard", line: "r", agent: "b", as: "Pat", band: "clear", text: "Lentils." },
  { tick: 10, kind: "wake", agent: "b", heardLines: ["r"], text: "Private. Pat said: “Lentils.”" },
];

it("keeps the old view reproducible and hides an unheard or late question in the received view", () => {
  for (const context of [[offer], [offer, heard], [offer, heard, { ...shown, tick: 8, text: "Nothing" }]]) {
    const { old, received } = reviewContext([...context, ...answer]);
    expect(old?.text).toContain(offer.text);
    expect(received?.text).toBe("lentils | TARGET p to b “Lentils.”");
    expect(received?.event.stance).toBe("mentioned");
  }
  const { received } = reviewContext([offer, heard, shown, ...answer]);
  expect(received?.text).toBe("lentils | b “Want me to buy lentils?” • TARGET p to b “Lentils.”");
  expect(received?.event).toMatchObject({ cutoff: "speech", stance: "requested" });
});

it("leaves masked words and an unidentified voice unresolved, even in the same tick", () => {
  const text = "Want ... to buy lentils?";
  const { received } = reviewContext([offer, { ...heard, band: "partial", text, as: "someone" },
    { ...shown, tick: 8, text: "someone (partly heard) said: “" + text + "”" }, ...answer]);
  expect(received?.text).toBe("lentils | someone “Want ... to buy lentils?” • TARGET p to b “Lentils.”");
  expect(received?.event.stance).toBe("mentioned");
  const voice = reviewContext([offer, { ...heard, as: "someone" },
    { ...shown, text: "someone said: “" + offer.text + "”" }, ...answer]).received;
  expect(voice?.text).toContain("someone “" + offer.text + "”");
  expect(voice?.event.stance).toBe("requested");
  const [said, ...rest] = answer;
  if (!said) throw Error("Missing answer.");
  const late = reviewContext([offer, heard, said, { ...shown, tick: 8 }, ...rest]);
  expect(late.received?.text).not.toContain(offer.text);
});

it("uses the start of a draft and includes only a previous text actually shown by then", () => {
  const incoming = { kind: "phone", agent: "b", to: "p", messageId: "m", text: offer.text, tick: 2 };
  const open = { kind: "phone-presented", agent: "p", from: "b", messageId: "m", text: offer.text, via: "prompt", tick: 4 };
  const prompt = { kind: "wake", agent: "p", text: "Text message from Billy (@b): “" + offer.text + "”", tick: 4 };
  const send = { kind: "phone", agent: "p", to: "b", messageId: "reply", tick: 12, text: "Lentils.", composed: true };
  const draft = { ...send, kind: "phone-draft", tick: 8, durationSec: 4, characters: 8, typingWpm: 24 };
  const received = [
    send, { tick: 14, kind: "phone-presented", agent: "b", from: "p", messageId: "reply", text: "Lentils.", via: "prompt" },
    { tick: 14, kind: "wake", agent: "b", text: "Text message from Pat (@p): “Lentils.”" },
  ];
  const timely = reviewContext([incoming, open, prompt, draft, ...received]);
  expect(timely.received?.text).toContain("b (text) “" + offer.text + "”");
  expect(timely.received?.event).toMatchObject({ cutoff: "draft", stance: "requested" });
  const late = reviewContext([incoming, draft, { ...open, tick: 10 }, { ...prompt, tick: 10 }, ...received]);
  expect(late.old?.text).toContain(offer.text);
  expect(late.received?.text).toBe("lentils | TARGET p to b (text) “Lentils.”");
  for (const drafts of [[], [draft, draft]]) {
    const ambiguous = reviewContext([incoming, open, prompt, ...drafts, ...received]);
    expect(ambiguous.received?.event).toMatchObject({ cutoff: "unknown", context: 0 });
  }
});
