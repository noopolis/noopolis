import { describe, expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { sceneCast } from "./society-scene.ts";
import { physicalContext, recentExperience, visitPlan } from "./society-continuity.ts";
import { conversationCue, groundedSituation } from "./society-turn-evidence.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

function errand(signs: string[] = []) {
  const spec: AgentMindSpec = {
    id: "p", name: "Alex", home: "flat", body: "llm", rules: "deterministic", voice: false,
    day: [{ at: 570, to: "market" }, { at: 580, to: "flat" }, { at: 585, to: "neighbor" }, { at: 595, to: "flat" }],
  };
  const places = [
    worldPlace({ id: "flat", kind: "home", name: "Home", bundles: [{ bundle: "room-with-rules", params: { signs } }] }),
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

it("retains contrary replies in order without attributing plans to a bystander or exposing a line early", () => {
  const { world, view, event } = errand();
  world.speak("q", "No, I'll go instead.", "normal", "p");
  event(22, "notice", "flat");
  expect(recentExperience(world, "p", view.minute)).not.toContain("instead");
  world.speak("q", "Still get the flour please.", "normal", "p");
  world.speak("q", "Remember the private call.", "normal");
  world.speak("q", "Don't say this.", "normal", "p");
  const lines = world.of("p").heard;
  for (const line of lines) line.read = true;
  const partial = lines.at(-1);
  if (partial) partial.band = "partial";
  event(24, "notice", "flat");
  const past = recentExperience(world, "p", view.minute);
  expect(past).toMatch(/09:20 Pat said to you .*instead.*09:22 Pat said to you .*flour/);
  expect(past).not.toMatch(/private|say this/);
  expect(recentExperience(world, "p", view.minute + 61)).not.toContain("flour");
});

it("distinguishes a nearby offer from an imagined item or an offer in a different room", () => {
  const { world, spec, view } = errand();
  const context = () => groundedSituation(wakeParts(world.wakeInput("p", { posts: [], messages: 0, reach: [] })), world, spec, view);
  world.of("q").spot = "bedroom";
  world.of("p").spot = "kitchen";
  const item = { id: "paper", kind: "goods", label: "paper", count: 1 } as const;
  world.addItem("q", item);
  world.offers.push({ from: "q", to: "p", item, place: "flat", minute: 560 });
  expect(context()).toContain("Nothing is laid out");
  expect(context()).toContain("no phone");
  world.of("q").spot = "kitchen";
  expect(context()).toContain("Within reach to take now: paper.");
  world.log("verb", { agent: "p", verb: "take", ok: false, params: { item: "tape" }, result: "Nothing here." });
  expect(recentExperience(world, "p", view.minute)).toContain("couldn't get tape");
});

it("keeps table work grounded in the tools, groceries and materials available", () => {
  const { world } = errand(["On the table are cardboard and the shopping list."]);
  const tasks = createTasks(world);
  world.of("p").spot = "kitchen";
  const actions = () => world.targets("p").dependent?.["use.action"]?.options.table;
  const use = (action: string) => useThing(world, "p", "table", action, () => {});
  expect(actions()).toContain("write list");
  expect(actions()).not.toContain("wipe groceries");
  expect(actions()).not.toContain("cut cardboard");
  expect(use("cut cardboard")).toContain("need the scissors");
  expect(use("wipe groceries")).toContain("aren't carrying");
  world.addItem("p", { id: "scissors", label: "scissors", count: 1, kind: "tool" });
  world.addItem("p", { id: "milk", label: "milk", count: 1, kind: "goods" });
  expect(actions()).toContain("wipe groceries");
  expect(actions()).toContain("cut cardboard");
  expect(use("cut cardboard")).toContain("You cut cardboard");
  tasks.start({ agent: "p", taskId: "cut", action: "cut cardboard", place: "flat", prop: "table", room: "kitchen", startedSec: 0, durationSec: 90 });
  world.of("p").items = [];
  tasks.advance(10);
  expect(world.record.at(-1)).toMatchObject({ kind: "task_end", reason: "no longer holding scissors", status: "interrupted" });
  const plain = errand().world;
  plain.of("p").spot = "kitchen";
  expect(plain.targets("p").dependent?.["use.action"]?.options.table).not.toContain("write list");
  expect(useThing(plain, "p", "table", "cut cardboard", () => {})).toContain("no cardboard");
});

it("allows brief responses only as an option after clear, recent direct conversation", () => {
  const line = { called: true, band: "clear", minute: 400, text: "I am nearly ready." } as const;
  expect(conversationCue([line], 401)).toContain("single word");
  expect(conversationCue([{ ...line, text: "Where is it?" }], 400)).toContain("missing detail");
  expect(conversationCue([line], 403)).toBe("");
  expect(conversationCue([{ ...line, called: false }], 400)).toBe("");
  expect(conversationCue([{ ...line, band: "partial" }], 400)).toBe("");
});

it("hides people and hot drinks behind a wall without muting a call across it", () => {
  const { spec, world, view } = errand();
  const cast = [spec, { ...spec, id: "q", name: "Pat" }];
  world.of("p").spot = "bedroom";
  world.of("q").spot = "kitchen";
  world.homeProps.record("flat", "kettle", "make mate", "Pat", world.homeMinute());
  expect(sceneCast(world, cast, "p")).not.toContain("Pat");
  expect(physicalContext(world, "p", view)).not.toMatch(/Pat|hot mate/);
  const hearing = world.speak("q", "Alex, are you up?", "shout", "p");
  expect(hearing.heardBy).toContain("p");
  world.of("p").spot = "kitchen";
  expect(sceneCast(world, cast, "p")).toContain("Pat");
  expect(physicalContext(world, "p", view)).toContain("pour cup first");
});
