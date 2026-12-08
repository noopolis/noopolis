import { describe, expect, it } from "vitest";
import { habitAction, mechanicalAction, type AgentMindSpec } from "./society-bodies.ts";

const spec = (rules: AgentMindSpec["rules"]): AgentMindSpec => ({ id: "nora-lin", name: "Nora Lin", body: "mechanical", rules, voice: false });

describe("society bodies", () => {
  it("replays the same actions for the same seed", () => {
    const run = (seed: string) => Array.from({ length: 12 }, (_, beat) => mechanicalAction(spec("stochastic"), beat, seed).text);
    expect(run("evening")).toEqual(run("evening"));
    expect(new Set(run("evening")).size).toBeGreaterThan(1);
  });

  it("keeps a fixed routine without a seed", () => {
    const at = (beat: number, seed: string) => mechanicalAction(spec("deterministic"), beat, seed).text;
    expect([0, 1, 2, 3].map((beat) => at(beat, "a"))).toEqual([0, 1, 2, 3].map((beat) => at(beat, "b")));
  });

  it("scores the habit model's choice", () => {
    const action = habitAction({ ...spec("deterministic"), body: "custom" }, 3);
    expect(action.reason).toMatch(/^the habit model scores it \d+%$/);
  });
});
