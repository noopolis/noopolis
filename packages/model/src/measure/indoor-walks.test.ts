import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";

const row = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, place: "flat", room: "kitchen", agent: "a", ...fields });
const spot = row(10, "spot", { durationSec: 10, spot: "kitchen" });
const speech = row(11, "say", { agent: "b", to: "a", text: "Coffee?", line: "one", estimatedSpeechSec: 2 });
const listening = row(11, "listening", { line: "one" });
const receipt = row(13, "heard", { line: "one", band: "clear", as: "Ana" });
const cue = row(21, "wake", { heardLines: ["one"], text: "Ana said: “Coffee?”", timing: { source: "signal", lateSec: 7 } });
const observe = (...events: Record<string, unknown>[]) => auditBehavior(buildBehaviorTrace({
  simSecondsPerTick: 1, durationSec: 30, worldEvents: [row(0, "arrive"), ...events],
})).review.indoorWalks;

it("links a clear address by onset during an indoor walk to the actual receipt and the first prompt, even after the walk", () => {
  const seen = observe(spot, speech, listening, receipt, cue);
  expect(seen).toMatchObject({ intervals: 1, physical: [], contacts: [{ travelSec: 10, agent: "a", from: "b", heardSec: 3,
    promptSec: 11, afterHearingSec: 8, firstPrompt: true, signalLateSec: 7 }] });
  expect(observe(spot, speech, listening, receipt, { ...cue, tick: 14 }).contacts[0]).toMatchObject({ afterHearingSec: 1, promptSec: 4 });
  expect(observe(spot, speech, listening, receipt, { ...cue, text: "" }).contacts[0]).toMatchObject({ promptSec: null, afterHearingSec: null });
  expect(observe(spot, speech, receipt, cue).contacts[0]).toMatchObject({ heardSec: null, afterHearingSec: null });
});

it("uses explicit intervals and excludes a line before entry on the same tick or at the far boundary", () => {
  for (const durationSec of [null, -1, "10", 0]) expect(observe({ ...spot, durationSec }, speech, receipt).intervals).toBe(0);
  expect(observe({ ...spot, tick: 0 }, speech, receipt).intervals).toBe(0);
  expect(observe({ ...speech, tick: 10 }, spot, receipt).contacts).toEqual([]);
  expect(observe(spot, { ...speech, tick: 10 }, receipt).contacts).toHaveLength(1);
  expect(observe(spot, { ...speech, tick: 20 }, { ...receipt, tick: 22 }).contacts).toEqual([]);
  expect(observe(spot, speech, { ...receipt, band: "gist" }).contacts).toEqual([]);
  expect(observe(spot, speech, receipt, cue, { ...speech, tick: 22 }).contacts).toEqual([]);
});

it("counts motion effects once and distinguishes successful physical actions from refusals", () => {
  const verb = (tick: number, name: string, ok = true) => row(tick, "verb", { verb: name, ok });
  expect(observe(verb(10, "use"), spot, verb(10, "go"), verb(10, "take"), verb(11, "hand", false), verb(12, "go", false),
    verb(12, "say"), verb(13, "wait"), row(19, "go"), verb(19, "go"), verb(20, "use")).physical).toMatchObject([
    { kind: "take", ok: true }, { kind: "hand", ok: false }, { kind: "go", ok: false }, { kind: "go", ok: true },
  ]);
});
