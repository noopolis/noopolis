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
const said = at(1, "say", { agent: "a", line: "1", to: "b", text: "The keys are in the blue tin." });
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
