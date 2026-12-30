import { describe, expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { recentExperience, visitPlan } from "./society-continuity.ts";
import { groundedSituation } from "./society-turn-evidence.ts";
import { createWorld, worldPlace } from "./society-world.ts";

function errand() {
  const spec: AgentMindSpec = {
    id: "p", name: "Alex", home: "flat", body: "llm", rules: "deterministic", voice: false,
    day: [{ at: 570, to: "market" }, { at: 580, to: "flat" }, { at: 585, to: "neighbor" }, { at: 595, to: "flat" }],
  };
  const places = [
    worldPlace({ id: "flat", kind: "home", name: "Home" }),
    worldPlace({ id: "market", kind: "shop", name: "Market" }),
    worldPlace({ id: "neighbor", kind: "home", name: "Upstairs" }),
  ];
  const view: WorldView = { places, minute: 560, time: "09:20", tick: 0, where: () => ({ place: "flat", moving: false }) };
  const world = createWorld({ seed: "plans", agents: [spec, { ...spec, id: "q", name: "Pat" }], places, view, wake() {} });
  world.settle(new Map());
  const event = (minute: number, kind: string, place: string, agent = spec.id) => {
    Object.assign(view, { minute: 540 + minute, tick: (minute - 20) * 60, time: "09:" + minute });
    world.log(kind, { agent, place });
  };
  return { event, world, view, spec };
}

describe("personal itinerary", () => {
  it("recognizes an early return once, preserving a later errand and a second return", () => {
    const { event, world, view, spec } = errand();
    expect(visitPlan(world, spec, view).reached.size).toBe(0);
    event(20, "go", "market"); event(22, "arrive", "market");
    event(24, "go", "flat"); event(26, "arrive", "flat");
    expect([...visitPlan(world, spec, view).reached]).toEqual([[570, "09:22"], [580, "09:26"]]);
    const parts = wakeParts(world.wakeInput("p", { posts: [], messages: 0, reach: [] }));
    world.activeTasks.set("q", { agent: "q", prop: "kettle", place: "flat", room: world.roomOf("p") ?? "", action: "make coffee",
      taskId: "t", startedSec: 566 * 60, durationSec: 75 });
    const context = groundedSituation(parts, world, spec, view);
    for (const text of [context, parts.news.join(" ")]) {
      expect(text).toContain("09:30 Market (already reached at 09:22)");
      expect(text).toContain("09:45 Upstairs (planned)");
      expect(text).toContain("09:55 Home (planned)");
      expect(text).not.toContain("Your planned day has not started");
    }
  });
  it("does not claim an arrival from somebody else's trip or from a reroute", () => {
    const { event, world, view, spec } = errand();
    event(21, "go", "market", "q"); event(23, "arrive", "market", "q");
    event(24, "go", "market"); event(25, "go", "neighbor"); event(26, "arrive", "neighbor");
    expect(visitPlan(world, spec, view).reached.has(570)).toBe(false);
    expect(visitPlan(world, spec, view).reached.get(585)).toBe("09:26");
    event(27, "session", "flat");
    expect(visitPlan(world, spec, view).reached.size).toBe(0);
  });
  it("updates an offer only when the matching recipient takes it", () => {
    const { world, view } = errand();
    world.log("hand", { agent: "p", to: "q", item: "bag", transferId: "first" });
    world.log("take", { agent: "q", from: "p", item: "bag", transferId: "other" });
    expect(recentExperience(world, "p", view.minute)).toContain("not taken");
    world.log("take", { agent: "q", from: "p", item: "bag", transferId: "first" });
    expect(recentExperience(world, "p", view.minute)).toContain("Pat took bag from you");
  });
});
