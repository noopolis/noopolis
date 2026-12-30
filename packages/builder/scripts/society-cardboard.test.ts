import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { handoffTools } from "./society-handoff.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const box = "large cardboard box", tape = "roll of tape";
function garage(items: string[] = [box, tape], at = "table") {
  const place = worldPlace({ id: "flat", name: "Flat", kind: "home", bundles: [
    { bundle: "room-with-rules", params: { signs: ["On the table are cardboard garage sketches."] } },
    { bundle: "household-items", params: { [at]: items } },
  ] });
  const agents = ["pat", "sam"].map((id): AgentMindSpec => ({
    id, name: id, home: "flat", body: "llm", voice: false, rules: "deterministic",
    items: [{ id: "shears-" + id, label: "scissors", kind: "tool", count: 1 }],
  }));
  const view: WorldView = { places: [place], time: "08:00", tick: 0, minute: 480, simTimeSec: 28800,
    where: () => ({ place: "flat", moving: false }) };
  const world = createWorld({ seed: "garage", view, places: [place], agents, wake() {} });
  world.settle(new Map());
  for (const spec of agents) world.of(spec.id).spot = "kitchen";
  const tasks = createTasks(world);
  const tick = (n: number) => { view.tick = n; view.simTimeSec = 28800 + n; tasks.advance(world.seconds()); };
  const cut = (agent = "pat") => useThing(world, agent, "table", "cut cardboard", () => {}, {
    checkHomeAction: tasks.occupied, onHomeAction(task) { tasks.start({ ...task, startedSec: world.seconds() }); },
  });
  const hands = (id: string) => handoffTools({ world, wake() {}, acted() {} }, id, (params, key) => String(Reflect.get(params, key) ?? ""));
  const look = (agent = "pat") => world.wakeInput(agent, { posts: [], messages: 0, reach: [] }).things.join(" ");
  const audit = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: 300, simSecondsPerTick: 1 }));
  return { world, tasks, tick, cut, hands, look, audit };
}

it("never cuts a sketch, a missing box, or a box left in another room", () => {
  for (const g of [garage([]), garage(["cardboard garage sketches", tape]), garage([box], "desk")]) {
    expect(g.look()).not.toContain("cut cardboard");
    expect(g.cut()).toContain("no cardboard");
    expect(g.tasks.current("pat")).toBeUndefined();
  }
});

it("makes an identified box and tape available and prevents a second cut on the same piece", () => {
  const g = garage();
  expect(g.look()).toContain(box);
  expect(g.look()).toContain(tape);
  expect(g.hands("sam").take({ item: "tape" })).toContain("You take");
  g.tick(1);
  expect(g.cut()).toContain("You start");
  expect(g.tasks.current("pat")).toMatchObject({ toolId: "shears-pat", materialId: "placed/flat/0" });
  expect(g.look("sam")).not.toContain("cut cardboard");
  expect(g.cut("sam")).toContain("already being cut");
  g.tick(91);
  const a = g.audit();
  expect(a.transfers.portable).toMatchObject({ errors: [], supplies: [{ recorded: true, materialId: "placed/flat/0" }] });
  expect(a.activity.outcomes).toEqual({ completed: 1 });
});

it("interrupts a cut when someone takes the box and never carries progress over to a substitute", () => {
  const g = garage([box, "small cardboard box"]);
  g.tick(1);
  expect(g.cut()).toContain("You start");
  g.tick(16);
  expect(g.hands("sam").take({ item: box })).toContain("You take");
  g.tick(17);
  expect(g.tasks.current("pat")).toBeUndefined();
  expect(g.world.record.at(-1)).toMatchObject({ status: "interrupted", reason: "materials out of reach" });
  expect(g.world.workProgress.describe("pat", "flat", "kitchen", g.world.seconds()).join(" ")).toContain("same piece");
  expect(g.cut()).toContain("90s");
  expect(g.tasks.current("pat")).toMatchObject({ materialId: "placed/flat/1" });
  g.tick(107);
  expect(g.audit().transfers.portable.errors).toEqual([]);
});

it("resumes work with both tools and the same piece still present", () => {
  const g = garage();
  g.tick(1);
  expect(g.cut()).toContain("You start");
  g.tick(31);
  g.tasks.interrupt("pat", "typing a text");
  g.tick(41);
  expect(g.cut()).toContain("60s remaining");
  g.tick(101);
  const a = g.audit();
  expect(a.activity.errors).toEqual([]);
  expect(a.transfers.portable.errors).toEqual([]);
});

it("requires a free hand for a real pickup even in a standalone world without a mind hook", () => {
  const g = garage();
  g.tick(1);
  g.cut();
  g.tick(31);
  expect(g.hands("pat").take({ item: "tape" })).toContain("You take");
  expect(g.tasks.current("pat")).toBeUndefined();
  g.tick(33);
  expect(g.cut()).toContain("60s remaining");
  g.tick(93);
  expect(g.audit().activity.errors).toEqual([]);
});
