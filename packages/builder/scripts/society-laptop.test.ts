import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { handoffTools } from "./society-handoff.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

function home(placed: string[] = [], owner?: string) {
  const place = worldPlace({ id: "flat", name: "Flat", kind: "home", bundles: [
    { bundle: "room-with-rules", params: { signs: ["Laptop desk with internet."] } },
    { bundle: "household-items", params: { desk: placed } },
  ] });
  const agents = ["pat", "sam"].map((id): AgentMindSpec => ({
    id, name: id, home: "flat", body: "llm", voice: false, rules: "deterministic",
    items: id === owner ? [{ id: "personal", label: "laptop", kind: "tool", count: 1 }] : [],
  }));
  const view: WorldView = { places: [place], time: "08:00", tick: 0, minute: 480, simTimeSec: 28800,
    where: () => ({ place: "flat", moving: false }) };
  const world = createWorld({ seed: "desk", view, places: [place], agents, wake() {} });
  world.settle(new Map());
  for (const spec of agents) world.of(spec.id).spot = "living room";
  const tasks = createTasks(world);
  const tick = (n: number) => { view.tick = n; view.simTimeSec = 28800 + n; tasks.advance(world.seconds()); };
  const work = (agent = "pat", action = "use laptop", thing = "desk") => useThing(world, agent, thing, action, () => {}, {
    checkHomeAction: tasks.occupied, onHomeAction(task) { tasks.start({ ...task, startedSec: world.seconds() }); },
  });
  const hands = (id: string) => handoffTools({ world, wake() {}, acted() {} }, id, (params, key) => String(Reflect.get(params, key) ?? ""));
  const look = (agent = "pat") => world.wakeInput(agent, { posts: [], messages: 0, reach: [] }).things.join(" ");
  const inspect = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: 600, simSecondsPerTick: 1 })).transfers.portable;
  return { world, tasks, tick, work, hands, look, inspect };
}

it("keeps desk writing available when no computer exists or the only device is still in someone's bag", () => {
  for (const g of [home(), home(["laptop charger"]), home([], "sam")]) {
    expect(g.look()).not.toContain("use laptop");
    expect(g.work()).toContain("need a laptop");
    expect(g.work("pat", "use laptop", "computer")).toContain("need a laptop");
    expect(g.work("pat", "write")).toContain("You start");
    expect(g.inspect()).toMatchObject({ recorded: true, devices: [], errors: [] });
  }
});

it("keeps a single desk laptop in use until the session ends and does not hide a second physical copy", () => {
  const g = home(["laptop"]);
  g.tick(1);
  expect(g.work()).toContain("180s");
  expect(g.look("sam")).not.toContain("use laptop");
  expect(g.work("sam")).toContain("already in use");
  expect(g.hands("sam").take({ item: "laptop" })).toContain("Someone is using");
  g.tick(181);
  expect(g.hands("sam").take({ item: "laptop" })).toContain("You take");
  expect(g.work("sam")).toContain("180s");
  g.tick(361);
  expect(g.inspect()).toMatchObject({ errors: [], devices: [{ toolId: "placed/flat/0" }, { toolId: "placed/flat/0" }] });
  const h = home(["laptop", "laptop"]);
  expect(h.work()).toContain("180s");
  expect(h.hands("sam").take({ item: "laptop" })).toContain("You take");
  expect(h.work("sam")).toContain("180s");
  h.tick(180);
  expect(h.inspect()).toMatchObject({ errors: [], devices: [{ toolId: "placed/flat/0" }, { toolId: "placed/flat/1" }] });
});

it("does not let a stale offer transfer a working laptop, and only interrupts on a valid handoff", () => {
  const g = home([], "pat");
  const offer = () => g.hands("pat").hand({ to: "sam", item: "laptop" });
  offer();
  expect(g.world.offers).toHaveLength(1);
  g.tick(1);
  expect(g.work()).toContain("180s");
  expect(g.world.offers).toHaveLength(0);
  expect(g.hands("sam").take({ item: "laptop" })).toContain("Nothing like");
  g.tick(31);
  g.hands("pat").hand({ item: "laptop", to: "nobody" });
  expect(g.tasks.current("pat")?.toolId).toBe("personal");
  offer();
  expect(g.tasks.current("pat")).toBeUndefined();
  expect(g.work("sam")).toContain("need a laptop");
  expect(g.hands("sam").take({ item: "laptop" })).toContain("You take");
  expect(g.work()).toContain("need a laptop");
  g.tick(32);
  g.hands("sam").hand({ item: "laptop", to: "pat" });
  g.hands("pat").take({ item: "laptop" });
  expect(g.work()).toContain("150s remaining");
  g.tick(182);
  expect(g.inspect().errors).toEqual([]);
});

it("requires picking a laptop back up from the floor and does not resume on another computer", () => {
  const g = home([], "pat");
  g.tick(1);
  g.work();
  g.tick(22);
  expect(g.hands("pat").hand({ item: "laptop", to: "here" })).toContain("You leave");
  expect(g.tasks.current("pat")).toBeUndefined();
  expect(g.work()).toContain("need a laptop");
  g.hands("pat").take({ item: "laptop" });
  expect(g.work()).toContain("159s remaining");
  expect(g.inspect().errors).toEqual([]);
  const h = home(["laptop"], "pat");
  h.tick(1);
  h.work();
  h.tick(21);
  h.hands("pat").hand({ item: "laptop", to: "sam" });
  h.hands("sam").take({ item: "laptop" });
  expect(h.work()).toContain("180s");
  expect(h.inspect()).toMatchObject({ errors: [], devices: [{ toolId: "personal" }, { toolId: "placed/flat/0" }] });
});
