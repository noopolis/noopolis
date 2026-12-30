import { attempts } from "./interaction-attempts.ts";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import { equivalents } from "./interaction-equivalents.ts";
import { readAhead } from "./interaction-availability.ts";

const scene = () => buildBehaviorTrace({
  durationSec: 30, simSecondsPerTick: 1, worldEvents: [
    { kind: "arrive", tick: 0, agent: "a", place: "flat" },
    { kind: "say", tick: 1, agent: "a", line: "one", text: "Morning. Tell me about the show.", estimatedSpeechSec: 5 },
    { kind: "phone-draft", tick: 8, agent: "a", to: "b", messageId: "id", characters: 3, typingWpm: 36, durationSec: 1 },
    { kind: "phone", tick: 9, agent: "a", to: "b", messageId: "id", composed: true, text: "Hi." },
    { kind: "phone-presented", tick: 10, agent: "b", from: "a", messageId: "id", via: "read", text: "Hi." },
  ],
});

it("moves a fragment past its own prompt without using a later full-line ending as a proxy", () => {
  const line = scene().speech[0];
  if (!line) throw Error("No speech");
  line.receipts = { b: { interruptedAfterSec: 1, receivedAfterSec: 1 }, c: { interruptedAfterSec: 2, receivedAfterSec: 2 } };
  readAhead(line, "b", 3);
  expect(line.receipts.b).toMatchObject({ interruptedAfterSec: 4, receivedAfterSec: 4 });
  expect(line.receipts.c?.interruptedAfterSec).toBe(2);
  expect(line.estimatedSpeechSec).toBe(5);
  line.endSec = 6;
  readAhead(line, "d", 7);
  expect(line.endSec).toBe(9);
});

it("keeps drafts, their eventual deliveries and public events together across neutral transformations", () => {
  const t = scene();
  t.publicSounds = [{ t: 1, agent: "a", seq: 1, clock: "00:00:01", key: "day", place: "flat", phase: "heard" }];
  expect(equivalents.find(e => e.name === "same events a day later")?.change(t)).toBe(true);
  expect(t.drafts?.[0]?.t).toBe(86408);
  expect(t.publicSounds[0]?.t).toBe(86401);
  expect(t.speech[1]?.t).toBe(86409);
  expect(equivalents.find(e => e.name === "rename message identifiers")?.change(t)).toBe(true);
  expect([t.speech[1]?.messageId, t.drafts?.[0]?.messageId, t.textPresentations?.[0]?.messageId]).toEqual(Array(3).fill("id-renamed"));
});

it("accepts renamed inbox results, rejects a channel swap and traps a false lookup label", () => {
  const agent = "b", tick = 7, readId = "receipt", text = "Arrived.";
  const sent = { tick: 1, kind: "phone", agent: "a", to: agent, messageId: "m", text };
  const inbox = [sent,
    { tick, agent, kind: "wake", text: "Check." },
    { tick, agent, kind: "phone-presented", from: "a", sender: "A", text, readId, messageId: "m", via: "read" },
    { tick, agent, kind: "verb", verb: "read", ok: true, params: {}, readId, readStatus: "content",
      result: "To your phone, on Moltnet:\n- A: “Arrived.”" },
    { tick, agent, kind: "verb", verb: "read", ok: true, params: {}, readId: "empty", readStatus: "empty", result: "Nothing new." },
    { tick, agent, kind: "decided", outcome: "observed" },
  ];
  const read = buildBehaviorTrace({ worldEvents: inbox, simSecondsPerTick: 1, durationSec: 60 });
  const original = auditBehavior(read);
  expect(original.texts.checked).toBe(1);
  expect(original.texts.errors).toEqual([]);
  expect(equivalents.find(e => e.name === "rename inbox result identifiers")?.change(read)).toBe(true);
  expect(read.textPresentations?.[0]?.readId).toBe("receipt-renamed");
  expect(auditBehavior(read).texts).toEqual(original.texts);
  const prompt = buildBehaviorTrace({ worldEvents: [
    sent, { tick, agent, kind: "phone-presented", from: "a", text, messageId: "m", via: "prompt" },
    { tick, agent, kind: "wake", text: "Text message from A: “Arrived.”" },
  ], simSecondsPerTick: 1, durationSec: 60 });
  expect(auditBehavior(prompt).texts.errors).toHaveLength(0);
  expect(attempts.find(e => e.name.startsWith("claim a prompt"))?.change(prompt)).toBe(true);
  expect(auditBehavior(prompt).texts.errors[0]?.summary).toContain("inbox");
  expect(attempts.find(e => e.name.startsWith("count an empty"))?.change(read)).toBe(true);
  expect(original.decisions.outcomes).toEqual({ observed: 1 });
  expect(auditBehavior(read).decisions.outcomes).toEqual({ inconsistent: 1 });
});

it("changes only draft evidence to expose a same-tick conflict on an otherwise clean task", () => {
  const base = { agent: "a", action: "wash hands", prop: "sink", taskId: "one", durationSec: 10 };
  const t = buildBehaviorTrace({ durationSec: 30, simSecondsPerTick: 1, worldEvents: [
    { tick: 0, agent: "b", kind: "arrive", place: "flat" },
    { tick: 1, kind: "used", ...base }, { tick: 11, kind: "task_end", status: "completed", ...base },
  ] });
  expect(auditBehavior(t).activity.errors).toEqual([]);
  expect(attempts.find(e => e.name.startsWith("start typing"))?.change(t)).toBe(true);
  const report = auditBehavior(t);
  expect(report.texts.errors).toEqual([]);
  expect(report.activity.errors).toMatchObject([{ issue: "two-handed work and typing started out of order" }]);
});
