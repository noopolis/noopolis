import { withInboxResult } from "./inbox-test-support.ts";
import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";

const message = { text: "Kid wanted you to see her drawing of the storm.", messageId: "M" };
const send = { tick: 2, kind: "phone", agent: "p", to: "q", ...message };
const read = { tick: 8, kind: "phone-presented", agent: "q", from: "p", via: "read", ...message };
const claim = { tick: 24, kind: "say", agent: "q", to: "r", text: "Hey. Look. Dad sent Erin’s drawing." };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents: [
  { tick: 0, kind: "arrive", place: "kitchen", agent: "q" }, ...worldEvents.flatMap(withInboxResult)], simSecondsPerTick: 1, durationSec: 900 });
const screen = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).review.mediaReferences;

it("pairs a spoken media claim with the earlier text the speaker was actually shown", () => {
  expect(screen(send, read, claim)).toMatchObject([{ earlier: 8, t: 24, agent: "q", from: "p", afterSec: 16,
    text: claim.text, message: message.text, topic: "drawing" }]);
  expect(observerTimeline(trace(send, read, claim)).pairs.some(p => p.label.includes("drawing"))).toBe(true);
  expect(screen(send, read, { ...claim, text: "Look at the drawing he sent me!" })).toHaveLength(1);
});

it("excludes promises, questions, negations, descriptions and unrelated topics", () => {
  for (const text of ["I can send you the drawing.", "Has she sent a drawing?", "Dad hasn't sent the drawing.",
    "She sent a description of her drawing.", "Look, he sent the photo.", "He sent a text about the drawing.",
    "He said he was drawing.", "Look. He texted about Erin's drawing."]) {
    expect(screen(send, read, { ...claim, text }), text).toEqual([]);
  }
  const text = "This is my favorite picture.";
  expect(screen({ ...send, text }, { ...read, text }, { ...claim, text: "He sent me a photo." })).toHaveLength(1);
});

it("requires a verified delivery before the line, to this speaker, in the preceding five minutes", () => {
  expect(screen(send, claim)).toEqual([]);
  expect(screen(send, { ...read, text: "Something else about a drawing" }, claim)).toEqual([]);
  expect(screen(send, read, { ...claim, agent: "r" })).toEqual([]);
  expect(screen(send, { ...read, via: "prompt" }, claim)).toEqual([]);
  expect(screen(send, read, { ...claim, tick: 309 })).toEqual([]);
  expect(screen(send, claim, { ...read, tick: 24 })).toEqual([]);
  expect(screen(send, { ...read, tick: 24 }, claim)).toHaveLength(1);
});

const sender = (...events: Record<string, unknown>[]) => auditBehavior(trace(...events)).review.outgoingMedia;

it("distinguishes the wording of an outgoing text from proof that the recipient saw even the text", () => {
  const text = "Hi, here's Su’s drawing.";
  expect(sender({ ...send, text })[0]).toMatchObject({ topics: ["drawing"], offer: "drawing", verified: false });
  expect(sender({ ...send, text }, { ...read, text })[0]).toMatchObject({ offer: "drawing", verified: true });
  expect(sender({ ...send, text: "All done\u2014sending you a photo of the drawing." })[0]?.offer).toBe("picture");
  expect(sender({ ...send, text: "I'm attaching the PDF." })[0]?.offer).toBe("document");
  expect(sender({ ...send, text: "Here are the videos." })[0]?.offer).toBe("video");
  for (const words of ["Send the picture.", "Sending a photo?", "I can't send the sheet.", "Can we show her the drawing?",
    "I am sending you the address for the picture.", "Here’s a description of a sketch.", "I'll send the video later."])
    expect(sender({ ...send, text: words })[0]?.offer, words).toBeNull();
});

it("links a terse report only to the sender's most recent related send within five minutes", () => {
  const report = { ...claim, agent: "p", text: "Sent. They are upstairs." };
  expect(sender(send, read, report)).toMatchObject([{ offer: null, verified: true, reports: [
    { afterSec: 22, reference: "unspecified" },
  ] }]);
  expect(sender(send, { ...report, tick: 302, text: "I sent it to Erin." })[0]?.reports).toHaveLength(1);
  for (const events of [
    [claim], [{ ...report, text: "I'll send it." }], [{ ...report, text: "Not sent." }],
    [{ ...report, tick: 303 }], [{ ...send, tick: 9, text: "Back soon", messageId: "R" }, report],
  ]) expect(sender(send, ...events)[0]?.reports).toEqual([]);
  expect(sender(send, { ...report, text: "I sent her the drawing." })[0]?.reports[0]?.reference).toBe("drawing");
  const pairs = observerTimeline(trace(send, read, report)).pairs;
  expect(pairs.some(p => p.label.includes("reported sending something"))).toBe(true);
});
