import { expect, test } from "vitest";
import { gradeRealism } from "./realism-grade.ts";

const say = (agent: string, text: string, minute: number, place = "home") => ({ kind: "say", agent, text, minute, place });
const activity = (activity: string, minute: number) => ({ kind: "activity", activity, minute, place: "home" });

test("sub-minute conversation scores highly and only another speaker answers", () => {
  const worldEvents = [say("a", "Coffee?", 8), say("a", "Still hot.", 8), say("b", "Please.", 8)]
    .map((line, tick) => JSON.stringify({ ...line, tick })).join("\n");
  const result = gradeRealism({ worldEvents, simSecondsPerTick: 7 });
  expect(result.grade).toBe("A");
  expect(result.socialGapSec).toEqual({ count: 2, median: 7, p90: 7 });
  expect(result.questionReplyLagSec).toEqual({ count: 1, median: 14, max: 14, slowReplies: 0 });
  expect(result.turnShape.shortTurnShare).toBe(1);
});

test("slow, repetitive boilerplate and bundled exposition score poorly", () => {
  const script = "Madrid invoice? Paid by card. Can you confirm?";
  const result = gradeRealism({ worldEvents: [
    say("a", script, 0), say("b", "As an AI, I cannot confirm without checking.", 6),
    say("a", script, 12), say("b", "Scheduled for 10:00.", 18),
  ] });
  expect(result.score).toBeLessThan(50);
  expect(result.roboticLeaks.count).toBe(4);
  expect(result.turnShape.bundledTurnRate).toBe(0.5);
  expect(result.repetition.catchphraseRate).toBe(0.25);
  expect(result.earlySeedDump.rate).toBe(1);
  expect(result.questionReplyLagSec.slowReplies).toBe(2);
});

test("clock wraps across days, other rooms do not answer, sessions expire", () => {
  const worldEvents = [
    say("a", "Up?", 1439), say("b", "Yes.", 0, "shop"), say("c", "Yeah.", 1),
    say("a", "Again?", 1439), say("b", "No.", 31),
  ];
  const result = gradeRealism({ worldEvents });
  expect(result.socialGapSec).toEqual({ count: 1, median: 120, p90: 120 });
  expect(result.questionReplyLagSec).toEqual({ count: 1, median: 120, max: 120, slowReplies: 0 });
  expect(result.utterancesByPlace).toEqual({ home: 4, shop: 1 });
});

test("tier transitions break blocks and ambient turns stay out of gap metrics", () => {
  const result = gradeRealism({ worldEvents: [
    activity("read", 1), say("a", "Hmm", 1), say("b", "What?", 5),
    activity("tv", 6), say("a", "Listen", 7), say("a", "There", 8),
    activity("cook", 9), say("b", "Hungry?", 10), say("a", "Yes", 11),
  ] });
  expect(result.quietGapSec).toEqual({ count: 1, median: 240 });
  expect(result.socialGapSec.count).toBe(1);
  expect(result.questionReplyLagSec.count).toBe(2);
});

test("empty logs and non-speech records cannot earn a passing score", () => {
  expect(gradeRealism({ worldEvents: [{ kind: "bank" }, { kind: "post", text: "Hi" }, ""] }).score).toBe(0);
});

test("stop-only grams, same-turn repeats and different speakers do not count", () => {
  const result = gradeRealism({ worldEvents: [
    say("a", "I am in the garden by my house. Garden by my house.", 0),
    say("b", "Garden by my house.", 1), say("a", "I am in the kitchen.", 2),
  ] });
  expect(result.repetition.repeatedSpeakerNgrams).toBe(0);
});
