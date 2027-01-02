import { withInboxResult } from "./inbox-test-support.ts";
import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";

const at = (tick: number, kind: string, details: Record<string, unknown>) =>
  ({ tick, kind, agent: "shopper", place: "flat", ...details });
const talk = (text: string, speaker = "p", line = "L", start = 1, name = "Pat Lee") => [
  at(start, "say", { agent: speaker, text, line, to: "shopper", estimatedSpeechSec: 1 }),
  at(start + 1, "heard", { line, as: name, band: "clear", text }),
  at(start + 2, "wake", { heardLines: [line], text: name + " said: “" + text + "”" }),
];
const text = "Milk and bread, please.";
const send = at(8, "phone", { agent: "p", to: "shopper", text, messageId: "M" });
const read = at(12, "phone-presented", { from: "p", text, messageId: "M", via: "read" });
const milk = { label: "whole milk", count: 1, note: "for Pat Lee", reserved: true };
const buy = at(10, "bank", { place: "market", action: "pay basket by debit card", goods: [milk] });
const unpack = at(18, "unpacked", { goods: [{ label: "whole milk", count: 1 }] });
const decline = talk("I'm fine for milk and bread. Just coffee and eggs.");
const trace = (worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents: [at(0, "arrive", {}), ...worldEvents.flatMap(withInboxResult)],
  simSecondsPerTick: 1, durationSec: 100 });
const audit = (...events: Record<string, unknown>[]) => auditBehavior(trace(events)).review.shoppingRequests[0];

it("keeps the latest information at checkout separate from later corrections and stocking the wrong kitchen", () => {
  const events = [...decline, send, buy, read, unpack];
  expect(audit(...events)).toMatchObject({ who: "p", agent: "shopper", latest: { stance: "declined", via: "speech", t: 3 },
    later: { stance: "requested", via: "text", t: 12 }, outcome: "stored-without-receipt", storedAt: "flat", receipt: null });
  expect(audit(...decline, send, { ...read, tick: 9 }, buy)).toMatchObject({ latest: { stance: "requested", via: "text" }, later: null });
  expect(audit(...decline, send, { ...read, tick: 9, text: "changed" }, buy)?.latest?.stance).toBe("declined");
  expect(audit(...decline, send, buy)?.later).toBeNull();
  expect(observerTimeline(trace(events)).pairs.filter(p => p.label.includes("Pat Lee"))).toHaveLength(3);
});

it("requires the named person, matching word, good hearing and actual presentation", () => {
  expect(audit(...talk("Milk and bread, yes. And eggs."), buy)?.latest?.stance).toBe("requested");
  expect(audit(...talk("We are fine for bread, please bring milk."), buy)?.latest?.stance).toBe("requested");
  expect(audit(...talk("Do you need milk?"), buy)?.latest?.stance).toBe("mentioned");
  expect(audit(...talk("No bread, please."), buy)?.latest).toBeNull();
  expect(audit(...talk("Butter please."), buy)?.latest).toBeNull();
  expect(audit(...decline.slice(0, 2), buy)?.latest).toBeNull();
  expect(audit(...decline, ...talk("Get milk, please.", "other", "K", 5, "Someone Else"), buy)?.latest?.stance).toBe("declined");
  expect(audit(...decline, ...talk("Get milk, please.", "other", "K", 5), buy)?.who).toBeNull();
  expect(audit(...talk("No milk, please.", "p", "L", 11), { ...buy, tick: 17 })?.latest?.stance).toBe("declined");
  const named = { ...buy, goods: [{ ...milk, forAgent: "p" }] };
  expect(audit(send, named, read)).toMatchObject({ latest: null, later: { via: "text" } });
  expect(audit(...decline.map(e => e.kind === "heard" ? { ...e, band: "partial" } : e), named)?.latest).toBeNull();
  expect(audit(...decline.map(e => e.kind === "wake" ? { ...e, text: "No quote" } : e), named)?.latest).toBeNull();
});

it("requires a matched pickup by the intended person, not a deposit, someone else's pickup or unverified offer", () => {
  const drop = at(11, "leave-item", { item: "whole milk", transferId: "T", spot: "doorway" });
  const take = at(15, "take", { agent: "p", item: "whole milk", transferId: "T", spot: "doorway" });
  expect(audit(...decline, buy, drop)?.outcome).toBe("deposited");
  expect(audit(...decline, buy, drop, { ...take, agent: "q" })?.receipt).toBeNull();
  expect(audit(...decline, buy, drop, { ...take, transferId: "other" })?.receipt).toBeNull();
  expect(audit(...decline, buy, drop, take, { ...unpack, agent: "p" })).toMatchObject({ outcome: "received", receipt: "00:00:15", storedBy: "p" });
  const sameLabel = { ...buy, goods: [milk, { label: "whole milk", count: 1 }] };
  expect(audit(...decline, sameLabel, drop, take)?.outcome).toBe("ambiguous");
  const sorted = { ...buy, goods: [{ ...milk, forAgent: "p" }, { label: "whole milk", count: 1 }] };
  expect(audit(sorted, { ...drop, forAgent: "p" }, { ...take, forAgent: "p" }, unpack))
    .toMatchObject({ outcome: "received", receipt: "00:00:15", storedAt: null });
  expect(audit(sorted, { ...drop, forAgent: "p" }, take)?.receipt).toBeNull();
});

it("compares the reminder in the actual collection and payment prompts, without assuming recollection", () => {
  const ask = "No milk, please.";
  const pick = at(8, "pick", { place: "market", reserved: true, item: "whole milk", price: 60, section: "checkout" });
  const omitted = at(7, "wake", { place: "market", text: "Reserved milk here.", heardLines: [] });
  const shown = { ...omitted, tick: 9, text: "Earlier, Pat said “" + ask + "”" };
  expect(audit(...talk(ask), omitted, pick, shown, buy)).toMatchObject({ atCollection: false, atPayment: true });
  expect(audit(...talk(ask), { ...omitted, text: undefined }, pick, buy)?.atCollection).toBeNull();
});

function heardOffer(offer: Record<string, unknown>) {
  const { line, to: agent, text } = offer;
  if (offer.tick !== 0) return [offer];
  return [offer, at(1, "heard", { agent, line, as: "Shopper", band: "clear", text }),
    at(1, "wake", { agent, heardLines: [line], text: "Shopper said: “" + String(text) + "”" })];
}

it("catches list replies, conditional requests and corrections while leaving offers alone", () => {
  const offer = at(0, "say", { line: "S", to: "p", text: "Need anything at the store?", estimatedSpeechSec: 1 });
  const lookup = (text: string, prior: Record<string, unknown> = offer) => audit(...heardOffer(prior), ...talk(text), buy)?.latest;
  expect(lookup("Milk and eggs.")).toMatchObject({ stance: "requested", basis: "shopping-reply" });
  expect(lookup("Flour and milk if they have any.")).toMatchObject({ stance: "requested", basis: "availability" });
  expect(lookup("A loaf. Maybe milk too.")).toMatchObject({ stance: "requested" });
  expect(lookup("No bread today\u2014milk instead.")).toMatchObject({ stance: "requested" });
  expect(lookup("No milk, please. Bread if they have it.")).toMatchObject({ stance: "declined" });
  for (const sentence of [
    "Milk and bread are my list.", "I'll get milk if they have it.", "There is milk in the fridge.",
    "Do you need milk?", "Don't go out for milk.", "Is there any milk left?",
    "Milk is for my coffee.", "Here's your milk.", "We still have milk.", "Who wants milk?",
  ]) expect(lookup(sentence)?.stance, sentence).toBe("mentioned");
  expect(lookup("Milk.", { ...offer, to: "else" })?.stance).toBe("mentioned");
  expect(lookup("Milk.", { ...offer, tick: 1 })?.stance).toBe("mentioned");
  expect(lookup("Milk.", { ...offer, text: "What's cooking?" })?.stance).toBe("mentioned");
  expect(audit(...talk("Milk."), { ...offer, tick: 4 }, buy)?.latest?.stance).toBe("mentioned");
  expect(audit(...heardOffer(offer), ...talk("Milk.", "p", "L", 125), { ...buy, tick: 140 })?.latest?.stance).toBe("mentioned");
});

it("keeps the direction of the errand, drink offers and explicit exclusions separate", () => {
  const offer = at(0, "say", { line: "S", to: "p", text: "Need anything from the shop?" });
  const label = (words: string, context: Record<string, unknown>[] = []) =>
    audit(...context.flatMap(heardOffer), ...talk(words), buy)?.latest;
  for (const text of ["I need milk.", "Still need milk.", "Want some milk?", "Need anything besides milk?",
    "Want me to buy milk?", "You get the milk alright?", "I have milk.", "If Julián sees milk, I would take it.",
    "Please tell me there's milk.", "Milk is on the shelf."])
    expect(label(text)?.stance, text).not.toBe("requested");
  for (const text of ["No bread or milk today.", "Just not milk.", "Anything that isn't milk.", "Grab something besides milk, please."])
    expect(label(text, [offer])?.stance, text).not.toBe("requested");
  for (const text of ["Milk and eggs are getting low.", "Milk too, we're nearly out.", "I need milk."])
    expect(label(text, [offer])?.stance, text).toBe("requested");
  expect(label("Don't forget the milk!")?.stance).toBe("requested");
  expect(label("If you go out, I need milk.")?.stance).toBe("requested");
  expect(label("Eggs and milk if there are any.")?.stance).toBe("requested");
  expect(label("Milk, if you see some.")?.stance).toBe("requested");
  expect(label("Milk and bread, if they have it.", [{ ...offer, text: "Everything OK with your neighbor's list?" }])?.stance).toBe("mentioned");
});

it("requires the list question in the speaker's earlier input, even when a clear receipt exists", () => {
  const offer = at(0, "say", { line: "S", to: "p", text: "Want milk or anything?", estimatedSpeechSec: 1 });
  const context = heardOffer(offer);
  const reply = talk("Yeah, milk.");
  const check = (...events: Record<string, unknown>[]) => audit(...events, buy)?.latest?.stance;
  expect(check(...context, ...reply)).toBe("requested");
  expect(check(offer, ...reply)).toBe("mentioned");
  expect(check(...context.slice(0, 2), ...reply)).toBe("mentioned");
  expect(check(...context.slice(0, 2), { ...context[2], text: "Wrong." }, ...reply)).toBe("mentioned");
  expect(check(...context.slice(0, 2), ...reply, { ...context[2], tick: 4 })).toBe("mentioned");
  expect(check(...heardOffer({ ...offer, text: "Want milk for breakfast?" }), ...reply)).toBe("mentioned");
});

it("separates availability reports from requests with a purpose, ordered alternatives and conditional follow-ups", () => {
  const label = (words: string, question = "") => {
    const context = question ? heardOffer(at(0, "say", { line: "S", to: "p", text: question })) : [];
    return audit(...context, ...talk(words), buy)?.latest?.stance;
  };
  expect(label("Grab milk if they've got any, so I can make breakfast.")).toBe("requested");
  expect(label("Low on milk and rice if you're still there.")).toBe("requested");
  expect(label("Milk too.", "I'll head down to the shop.")).toBe("requested");
  expect(label("Milk, or whatever looks good.", "Milk or whatever's available?")).toBe("requested");
  expect(label("Not here. Just milk, bread and eggs.", "No flour in this aisle?")).toBe("mentioned");
  expect(label("Yeah, milk and eggs if they have them.", "Everything alright with the neighbour's list?")).toBe("mentioned");
  for (const report of ["I'll grab milk so I can cook.", "Low on milk.", "Do you want milk?", "Do we have milk?"])
    expect(label(report), report).not.toBe("requested");
});

it("distinguishes shopping favors and substitutions from reported speech and handling a cupboard", () => {
  const label = (words: string, prior = "") => {
    const context = prior ? heardOffer(at(0, "say", { line: "S", to: "p", text: prior })) : [];
    return audit(...context, ...talk(words), buy)?.latest?.stance;
  };
  for (const text of ["Would you mind picking up some milk?", "Can you get the milk on my list?", "Could you add milk?",
    "Make that milk. Could you get two bottles?", "Make it milk instead, please.", "Wait, could you stop for milk?"])
    expect(label(text), text).toBe("requested");
  expect(label("Let's go with milk, thanks.", "I can get tea or milk. Which?")).toBe("requested");
  for (const text of ["He asked her to pick up milk.", "Get milk from the fridge.", "I told Sam to grab milk.",
    "Leave the milk to me.", "He's going to fetch milk.", "Would you mind pouring some milk?", "What does milk cost?"])
    expect(label(text, "Want me to grab some milk?"), text).not.toBe("requested");
});
