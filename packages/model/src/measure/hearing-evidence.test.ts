import { describe, expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, evaluateBehaviorPack, parseBehaviorPack, renderScreenplay } from "./index.ts";

const pack = parseBehaviorPack(`schema: noopolis.behavior-eval.v1
id: listen
name: Listeners
requireInteraction: true
rules:
  - { id: words, kind: invariant, name: words, category: spatial, stream: speech, when: {kind: say, volume: normal}, require: { isSolo: false }, gate: true }
  - { id: delivery, kind: distribution, name: presentation, category: action, stream: action, metric: addressed-delivery, gate: true }
`);
const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, place: "home", room: "kitchen", agent: "b", ...fields });
const utterance = "The keys are in the blue tin.";
const said = at(1, "say", { agent: "a", line: "1", to: "b", text: utterance });
const heard = at(1, "heard", { line: "1", band: "clear", as: "Anita" });
const cue = "Anita said: “The keys are in the blue tin.”";
const wake = at(3, "wake", { heardLines: ["1"], text: cue });
const trace = (...events: Record<string, unknown>[]) => buildBehaviorTrace({
  worldEvents: [at(0, "arrive"), said, ...events], simSecondsPerTick: 1, durationSec: 5,
});
const check = (...events: Record<string, unknown>[]) => evaluateBehaviorPack(pack, trace(...events));

describe("content of speech received by a particular listener", () => {
  it("exposes old entirely masked lines as voice contact, and missing masks as unknown", () => {
    const faint = { ...heard, band: "partial", text: "..." };
    const sample = trace(faint);
    expect(auditBehavior(sample).conversation).toMatchObject({ normalHearing: { voiceOnly: 1 },
      directed: [{ status: "not-intelligible" }] });
    expect(renderScreenplay(sample, { observableOnly: true })).toContain("b gist (all words masked)");
    expect(check(faint).failedGates).toContain("words");
    expect(check(faint).missingEvidence).toContain("audible interaction");
    const unknown = { ...heard, band: "partial" };
    expect(auditBehavior(trace(unknown)).conversation.normalHearing.unknown).toBe(1);
    expect(check(unknown).missingEvidence).toContain("word-level hearing");
    expect(check(faint, { ...heard, agent: "c" }).failedGates).not.toContain("words");
    expect(check({ ...heard, agent: "a" }).failedGates).toContain("words");
  });
  it("rejects a lost or substituted quote even when the prompt references the right id", () => {
    expect(check(heard, wake).failedGates).toEqual([]);
    for (const text of ["", "Quiet here.", "Anita said: “The keys are in the red tin.”", "Ben said: “The keys are in the blue tin.”", "NotAnita said: “The keys are in the blue tin.”",
      "It comes to mind that the keys are in the blue tin."]) {
      const turn = { ...wake, text };
      expect(check(heard, turn).failedGates).toContain("delivery");
      const seen = auditBehavior(trace(heard, turn)).conversation;
      expect(seen.directed).toMatchObject([{ status: "wrong-content", presentedAfterSec: null }]);
      expect(seen.prompts.verified).toBe(0);
    }
    const old = at(3, "wake", { heardLines: ["1"] });
    expect(check(heard, old).missingEvidence).toContain("prompt wording");
    expect(auditBehavior(trace(heard, old)).conversation.directed[0]?.status).toBe("unknown");
  });
  it("accepts and shows only a valid listener-specific mask", () => {
    const part = { ...heard, band: "partial", text: "The keys ... tin." };
    const seen = { ...wake, text: "Earlier, Anita (partly heard) said: “The keys ... tin.”" };
    expect(check(part, seen).failedGates).toEqual([]);
    expect(renderScreenplay(trace(part, seen), { observableOnly: true })).toContain("b partial “The keys ... tin.”");
    expect(check(part, wake).failedGates).toContain("delivery");
    const lie = { ...part, text: "hidden extra words" };
    expect(check(lie, seen).failedGates).toContain("delivery");
    expect(renderScreenplay(trace(lie, seen), { observableOnly: true })).not.toContain("hidden extra");
  });
  it("one quote cannot serve two lines or a different recipient", () => {
    const next = { ...said, tick: 2, line: "2" };
    const also = { ...heard, tick: 2, line: "2" };
    const both = { ...wake, heardLines: ["1", "2"] };
    expect(check(heard, next, also, both).failedGates).toContain("delivery");
    expect(check(heard, next, also, { ...both, text: cue + " | " + cue }).failedGates).toEqual([]);
    expect(check(heard, { ...wake, agent: "c" }).failedGates).toContain("delivery");
    expect(check(heard, { ...wake, heardLines: ["1", "1"] }).failedGates).toContain("delivery");
  });
});

describe("speech spans and recording boundaries", () => {
  const long = { ...said, estimatedSpeechSec: 6 };
  const listening = at(1, "listening", { line: "1" });
  const view = (durationSec: number, ...events: Record<string, unknown>[]) => buildBehaviorTrace({
    worldEvents: [at(0, "arrive"), long, listening, ...events], simSecondsPerTick: 1, durationSec,
  });
  it("leaves word-level hearing unscored at cutoff but flags a missing receipt after the deadline", () => {
    const short = view(7);
    const seen = auditBehavior(short);
    expect(seen.conversation.directed[0]).toMatchObject({ censored: true, status: "no-later-wake" });
    expect(seen.conversation.noWords).toEqual([]);
    expect(seen.conversation.unfinished).toHaveLength(1);
    expect(seen.embodiment.errors).toEqual([]);
    expect(evaluateBehaviorPack(pack, short).results[0]).toMatchObject({ status: "skipped", samples: 0 });
    expect(auditBehavior(view(8)).embodiment.errors[0]?.summary).toContain("missing hearing receipt");
    const finished = { ...heard, tick: 7 }, onTick = { ...wake, tick: 7 };
    expect(auditBehavior(view(8, finished, onTick)).embodiment.errors).toEqual([]);
    expect(auditBehavior(view(8, finished, onTick)).conversation.prompts.verified).toBe(1);
    expect(auditBehavior(view(8, onTick, finished)).conversation.prompts.errors).toHaveLength(1);
    expect(auditBehavior(view(6, wake)).conversation.prompts.errors).toHaveLength(1);
  });

  it("does not count a decision before the same-tick receipt as an opportunity for presentation", () => {
    const before = { ...wake, tick: 7, heardLines: [], text: "Still speaking." };
    const ready = { ...heard, tick: 7 };
    expect(auditBehavior(view(8, ready)).conversation.directed[0]?.censored).toBe(true);
    const cutoff = view(8, before, ready);
    expect(auditBehavior(cutoff).conversation.directed[0]).toMatchObject({ status: "no-later-wake", censored: true });
    expect(evaluateBehaviorPack(pack, cutoff).failedGates).not.toContain("delivery");
    const valid = view(12, before, ready, { ...wake, tick: 8 });
    expect(auditBehavior(valid).conversation.directed[0]).toMatchObject({ status: "presented", firstPrompt: true });
    expect(evaluateBehaviorPack(pack, view(12, ready, before)).failedGates).toContain("delivery");
    expect(auditBehavior(view(12, before, ready)).conversation.directed[0]).toMatchObject({ status: "no-later-wake", censored: false });
  });

  it("catches an undeclared exact quote in an early prompt even if properly delivered later", () => {
    const early = { ...wake, tick: 3, heardLines: [] };
    const ready = { ...heard, tick: 7 }, shown = { ...wake, tick: 7 };
    const hidden = view(10, early, ready, shown);
    expect(evaluateBehaviorPack(pack, hidden).failedGates).toContain("delivery");
    expect(auditBehavior(hidden).conversation.prompts.errors[0]?.summary).toContain("unlisted");
    for (const text of ["Memory of last week: " + cue, "Basil said: “" + utterance + "”", "Someone is speaking."]) {
      expect(evaluateBehaviorPack(pack, view(10, { ...early, text }, ready, shown)).failedGates).not.toContain("delivery");
    }
    // A previous presentation can still be remembered. Identical lines are ambiguous.
    const old = { ...said, line: "old", tick: 0 };
    const repeated = buildBehaviorTrace({ worldEvents: [old, { ...heard, tick: 0, line: "old" }, long, listening, early, ready, shown],
      durationSec: 10, simSecondsPerTick: 1 });
    expect(auditBehavior(repeated).conversation.prompts.errors).toEqual([]);
  });

  it("admits a departing listener's prefix only after the recorded cut, never the rest of the line", () => {
    const cut = { ...heard, tick: 3, band: "partial", interrupted: true, text: "The keys ..." };
    const shown = { ...wake, text: "Anita (partly heard) said: “The keys ...”" };
    const seen = auditBehavior(view(10, cut, shown));
    expect(seen.conversation.prompts.verified).toBe(1);
    expect(seen.conversation.directed[0]).toMatchObject({ firstPrompt: true, presentedAfterSec: 2 });
    expect(seen.embodiment.errors).toEqual([]);
    expect(auditBehavior(view(10, { ...shown, tick: 2 }, cut)).embodiment.errors[0]?.summary).toContain("before modeled");
    for (const extra of ["\n" + cue, "\nEarlier, " + cue, " | " + cue]) {
      const leaked = view(10, cut, { ...shown, text: shown.text + extra });
      expect(evaluateBehaviorPack(pack, leaked).failedGates).toContain("delivery");
      expect(auditBehavior(leaked).conversation.prompts.verified).toBe(0);
    }
    expect(evaluateBehaviorPack(pack, view(12, cut, shown, { ...wake, tick: 9, heardLines: [] })).failedGates).toContain("delivery");
    expect(evaluateBehaviorPack(pack, view(12, cut, { ...shown, text: shown.text + "\nMemory of a previous day: " + cue })).failedGates).not.toContain("delivery");
    const late = { ...cut, text: "... blue tin." };
    expect(auditBehavior(view(10, late)).conversation.prompts.errors[0]?.summary).toContain("incompatible");
    expect(auditBehavior(view(10, { ...cut, band: "clear", text: utterance })).conversation.prompts.errors).toHaveLength(1);
    const other = at(7, "heard", { ...heard, tick: 7, agent: "c" });
    expect(auditBehavior(view(10, cut, { ...wake, agent: "c" }, other)).embodiment.errors[0]?.agent).toBe("c");
  });
});
