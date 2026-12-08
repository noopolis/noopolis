import { describe, expect, it } from "vitest";
import { habitAction, mechanicalAction, type AgentMindSpec, type Whereabouts, type WorldView } from "./society-bodies.ts";
import { narratorLine } from "./society-fake.ts";

const spec = (rules: AgentMindSpec["rules"]): AgentMindSpec => ({ id: "nora-lin", name: "Nora Lin", body: "mechanical", rules, voice: false, home: "home-1" });
const view = (where: Whereabouts = { place: "home-1", moving: false }, minute = 450): WorldView => ({
  time: "07:30",
  minute,
  places: [
    { id: "home-1", name: "Household 1", kind: "home" },
    { id: "east-market", name: "East Market", kind: "shop" },
    { id: "north-park", name: "North Park", kind: "park" },
  ],
  where: () => where,
});

describe("society bodies", () => {
  it("replays the same seeded choices and only names places the world has", () => {
    const run = (seed: string) => Array.from({ length: 24 }, (_, beat) => mechanicalAction(spec("stochastic"), view(), beat, seed));
    expect(run("evening")).toEqual(run("evening"));
    const goes = run("evening").filter((action) => action.kind === "go");
    expect(goes.length).toBeGreaterThan(0);
    for (const action of goes) expect(["home-1", "east-market"]).toContain(action.kind === "go" ? action.to : "");
  });

  it("waits while walking and never sends an agent where it already is", () => {
    const walking = mechanicalAction(spec("deterministic"), view({ to: "east-market", moving: true }), 4, "a");
    expect(walking).toMatchObject({ kind: "wait", text: "keeps walking to East Market" });
    const home = Array.from({ length: 16 }, (_, beat) => mechanicalAction(spec("stochastic"), view(), beat, "a"));
    expect(home.some((action) => action.kind === "go" && action.to === "home-1")).toBe(false);
    const routine = Array.from({ length: 16 }, (_, beat) => mechanicalAction(spec("deterministic"), view(), beat, "a"));
    expect(new Set(routine.map((action) => action.text))).toEqual(new Set(["stays at Household 1"]));
  });

  it("lets the habit model read the clock", () => {
    const action = habitAction({ ...spec("deterministic"), body: "custom" }, view(), 3);
    expect(action.reason).toMatch(/^the habit model scores it \d+%$/);
  });

  it("narrates only what the prompt says about the world", () => {
    expect(narratorLine("Time: 07:31\nWho: Tomas Vega (mechanical body)\nAt: Household 1\nAction: walks to East Market\nReason: the routine says so"))
      .toBe("At 07:31 Tomas walks from Household 1 to East Market, since the routine says so.");
  });
});
