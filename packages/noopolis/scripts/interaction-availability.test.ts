import { buildBehaviorTrace } from "@noopolis/model";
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
