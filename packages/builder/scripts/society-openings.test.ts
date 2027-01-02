import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

function homes() {
  const places = ["flat", "other"].map(id => worldPlace({ id, name: id, kind: "home", bundles: [
    { bundle: "room-with-rules", params: { signs: ["The cello case by the window."] } },
  ] }));
  const home = (id: string) => id === "lee" ? "other" : "flat";
  const agents = ["pat", "sam", "lee"].map((id): AgentMindSpec => ({
    id, name: id, home: home(id), body: "llm", voice: false, rules: "deterministic",
  }));
  const view: WorldView = { places, time: "08:00", tick: 0, minute: 480, simTimeSec: 28800,
    where: id => ({ place: home(id), moving: false }) };
  const world = createWorld({ seed: "fixtures", view, places, agents, wake() {} });
  world.settle(new Map());
  for (const spec of agents) world.of(spec.id).spot = "living room";
  const tasks = createTasks(world);
  const tick = (n: number) => { view.tick = n; view.simTimeSec = 28800 + n; tasks.advance(world.seconds()); };
  const use = (agent: string, thing: string, action: string, timed = true) => useThing(world, agent, thing, action, () => {}, timed ? {
    checkHomeAction: tasks.occupied, onHomeAction(task) { tasks.start({ ...task, startedSec: world.seconds() }); },
  } : undefined);
  const choices = (id: string, prop: string) => world.targets(id).dependent?.["use.action"]?.options[prop] ?? [];
  const look = (id: string) => world.wakeInput(id, { posts: [], messages: 0, reach: [] }).things.join(" ");
  const audit = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: 300, simSecondsPerTick: 1 }));
  return { world, tasks, tick, use, look, choices, audit };
}

it.each(["window", "cello case"])("remembers completed changes to the %s without inventing its starting position", prop => {
  const h = homes();
  h.tick(0);
  expect(h.choices("pat", prop)).toEqual(expect.arrayContaining(["open", "close"]));
  expect(h.use("pat", prop, "close")).toContain("5s");
  h.tick(1);
  h.tasks.interrupt("pat", "left");
  expect(h.choices("sam", prop)).toEqual(expect.arrayContaining(["open", "close"]));
  expect(h.use("pat", prop, "close")).toContain("5s");
  h.tick(6);
  expect(h.look("sam")).toContain(prop + " (closed)");
  expect(h.look("lee")).not.toContain(prop + " (closed)");
  expect(h.choices("sam", prop)).toContain("open");
  expect(h.choices("sam", prop)).not.toContain("close");
  expect(h.use("sam", prop, "close")).toContain("already closed");
  expect(h.use("sam", prop, "open")).toContain("5s");
  h.tick(11);
  expect(h.look("pat")).toContain(prop + " (open)");
  expect(h.choices("pat", prop)).not.toContain("open");
  expect(h.use("pat", prop, "open")).toContain("already open");
  expect(h.use("pat", prop, "close")).toContain("5s");
  h.tick(16);
  expect(h.audit().review.fixtures.changes.summary).toMatchObject({ completed: 3, interrupted: 1, comparable: 2, repeated: 0 });
  h.tick(0);
  expect(h.choices("sam", prop)).toEqual(expect.arrayContaining(["open", "close"]));
});

it("shares the view and applause but allows only one person to move the same window at once", () => {
  const h = homes();
  expect(h.use("pat", "balcony door", "open")).toContain("5s");
  expect(h.choices("sam", "window")).toEqual(["look outside"]);
  expect(h.use("sam", "window", "close")).toContain("being moved");
  expect(h.use("sam", "living room window", "look outside")).toContain("30s");
  h.tick(5);
  expect(h.use("pat", "window", "look outside")).toContain("30s");
  expect(h.use("sam", "window", "open")).toContain("already open");
  expect(h.tasks.current("sam")?.action).toBe("look outside");
  expect(h.use("pat", "window", "applaud")).toContain("60s");
  expect(h.use("sam", "window", "applaud")).toContain("60s");
  h.tick(65);
  expect(h.look("sam")).toContain("window (open)");
});

it("applies untimed operations immediately and keeps home, room and prop boundaries", () => {
  const h = homes();
  h.use("pat", "window", "open", false);
  expect(h.use("sam", "window", "open", false)).toContain("already open");
  expect(h.choices("sam", "cello case")).toContain("open");
  expect(h.choices("lee", "window")).toContain("open");
  h.world.of("sam").spot = "kitchen";
  expect(h.look("sam")).not.toContain("window (open)");
  expect(h.use("sam", "window", "open", false)).toContain("Walk to living room");
});
