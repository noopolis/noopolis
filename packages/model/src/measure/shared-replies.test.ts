import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { sharedWording, SPEECH_UNDERWAY } from "./shared-replies.ts";

const text = "We're going to run out of coffee.";
it("distinguishes a shared phrase from a brief response, another room, and the speaker repeating themselves", () => {
  const a = { text, speaker: "p", room: "kitchen", start: 1 };
  const b = { ...a, text: "WE’RE going to run out of coffee!", speaker: "q", start: 4 };
  expect(sharedWording([b, a]).same).toHaveLength(1);
  expect(sharedWording([a, { ...b, text: "Were going to run out of coffee" }]).same).toHaveLength(0);
  for (const other of [{ ...b, start: 5 }, { ...b, speaker: "p" }, { ...b, room: "hall" }]) {
    expect(sharedWording([a, other])).toEqual({ opportunities: 0, same: [] });
  }
  expect(sharedWording([a, { ...b, text: "Really?" }])).toEqual({ opportunities: 1, same: [] });
  expect(sharedWording([a, b].map(l => ({ ...l, text: "Good morning" }))).opportunities).toBe(0);
  expect(sharedWording([a, { ...b, start: 1 }]).same).toHaveLength(1);
});

it("links the two decision prompts without presuming that a later speaker heard the unfinished sentence", () => {
  const at = (tick: number, agent: string, kind: string, data: object) => ({ tick, agent, kind, place: "flat", room: "kitchen", ...data });
  const events = [
    at(0, "child", "say", { line: "Q", text: "What?", estimatedSpeechSec: 1 }),
    ...["p", "q"].map(a => at(1, a, "heard", { line: "Q", band: "clear", text: "What?" })),
    at(1, "p", "wake", { heardLines: ["Q"], text: "Child said: “What?”" }),
    at(1, "p", "say", { line: "A", text, to: "child", estimatedSpeechSec: 2 }),
    at(1, "q", "listening", { line: "A" }),
    at(2, "q", "wake", { heardLines: ["Q"], speakingLines: ["A"], text: "Child said: “What?” " + SPEECH_UNDERWAY }),
    at(2, "q", "say", { line: "B", text, to: "child", estimatedSpeechSec: 2 }),
    at(3, "q", "heard", { line: "A", band: "clear", text }),
  ];
  const report = (worldEvents: Record<string, unknown>[]) => auditBehavior(buildBehaviorTrace({
    worldEvents, simSecondsPerTick: 1, durationSec: 8,
  })).conversation.sharedReplies;
  const expected = { first: "p", next: "q", sameTarget: true, commonLines: 1, beforeAvailable: true, promptedWithFirst: false };
  expect(report(events)).toMatchObject({ notices: 1, recorded: true, links: [{ ...expected, inProgressCue: true }] });
  const old = events.map(e => e.kind === "wake" ? at(e.tick, e.agent, "wake", { heardLines: ["Q"] }) : e);
  expect(report(old)).toMatchObject({ recorded: false, links: [{ ...expected, inProgressCue: null }] });
});
