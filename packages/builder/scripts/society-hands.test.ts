import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { expect, it } from "vitest";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { handoffTools } from "./society-handoff.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

function home() {
  const place = worldPlace({ id: "flat", name: "Flat", kind: "home", bundles: [
    { bundle: "room-with-rules", params: { signs: ["A sewing table for masks and a cello case."] } },
    { bundle: "household-items", params: { sewingtable: ["cotton mask"] } },
  ] });
  const agents = ["pat", "sam"].map((id): AgentMindSpec => ({
    id, name: id, home: "flat", body: "llm", voice: false, rules: "deterministic",
    items: [{ id: "cash", label: "cash", kind: "money", count: 300 },
      { id: "mate", label: "cup of mate", kind: "goods", count: 1, use: "drink" }],
  }));
  const view: WorldView = { places: [place], time: "08:00", tick: 0, minute: 480, simTimeSec: 28800,
    where: () => ({ place: "flat", moving: false }) };
  const world = createWorld({ seed: "hands", view, places: [place], agents, wake() {} });
  world.settle(new Map());
  for (const spec of agents) world.of(spec.id).spot = "living room";
  const stops: string[] = [];
  const tasks = createTasks(world, (task, status, reason) => stops.push([task.agent, task.action, status, reason].join("/")));
  let now = 0;
  const tick = (n: number) => {
    while (now < n) { view.tick = ++now; view.simTimeSec = 28800 + now; tasks.advance(world.seconds()); }
  };
  const use = (id: string, thing: string, action: string) => useThing(world, id, thing, action, () => {}, {
    checkHomeAction: tasks.occupied, interruptTask: tasks.interrupt,
    onHomeAction(task) { tasks.start({ ...task, startedSec: world.seconds() }); },
  });
  const hands = (id: string) => handoffTools({ world, wake() {}, acted() {}, interruptTask: tasks.interrupt }, id,
    (params, key) => String(Reflect.get(params, key) ?? ""));
  const audit = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: 300, simSecondsPerTick: 1 }));
  tick(1);
  return { world, tasks, tick, use, hands, audit, stops };
}

it("frees the payer's hands and lets the recipient choose to interrupt practice", () => {
  const h = home();
  expect(h.use("pat", "sewing table", "sew mask for 2 min")).toContain("120s");
  expect(h.use("sam", "cello case", "practice for 2 min")).toContain("120s");
  h.tick(11);
  expect(h.tasks.description("pat", h.world.seconds())).toContain("Both hands are busy");
  expect(h.hands("pat").hand({ item: "cash 400", to: "@sam" })).toContain("do not hold");
  expect(h.stops).toEqual([]);
  expect(h.hands("pat").hand({ item: "cash 257", to: "@sam" })).toContain("hold out");
  expect(h.stops).toEqual(["pat/sew mask/interrupted/handling an item"]);
  h.tick(13);
  h.hands("sam").take({ item: "cash 53" });
  expect(h.tasks.current("sam")?.action).toBe("practice");
  expect(h.hands("sam").take({ item: "cash 257" })).toContain("You take");
  expect(h.stops.at(-1)).toBe("sam/practice/interrupted/handling an item");
  h.tick(18);
  expect(h.use("pat", "sewing table", "sew mask")).toContain("110s remaining");
  expect(h.use("sam", "cello case", "practice")).toContain("108s remaining");
  h.tick(126);
  h.tick(128);
  const a = h.audit();
  expect(a.activity.errors).toEqual([]);
  expect(a.activity.outcomes).toEqual({ completed: 2, interrupted: 2 });
  expect(a.transfers.records).toMatchObject([{ receivedBy: "sam", afterSec: 2 }]);
});

it("does not leave a hand extended while sewing or revive a withdrawn offer after stopping", () => {
  const h = home();
  expect(h.hands("pat").hand({ item: "mate", to: "@sam" })).toContain("hold out");
  expect(h.hands("pat").hand({ item: "cash 50", to: "desk" })).toContain("You leave");
  h.tick(3);
  expect(h.use("pat", "sewing table", "sew mask for 1 min")).toContain("60s");
  expect(h.world.offers).toHaveLength(0);
  h.tick(4);
  expect(h.hands("sam").take({ item: "cash 50" })).toContain("You take");
  expect(h.tasks.current("pat")?.action).toBe("sew mask");
  h.tick(63);
  expect(h.hands("sam").take({ item: "mate" })).toContain("Nothing like");
  expect(h.hands("pat").hand({ item: "mate", to: "@sam" })).toContain("hold out");
  expect(h.hands("sam").take({ item: "mate" })).toContain("You take");
  expect(h.audit().transfers.inconsistent).toEqual([]);
});

it("pauses to handle a deposit or take a sip while leaving compatible activity in place", () => {
  const h = home();
  h.use("pat", "sewing table", "sew mask for 1 min");
  h.tick(11);
  expect(h.hands("pat").take({ item: "cotton mask" })).toContain("You take");
  expect(h.use("pat", "sewing table", "sew mask")).toContain("50s remaining");
  h.tick(21);
  expect(h.hands("pat").hand({ item: "cotton mask", to: "sewing table" })).toContain("You leave");
  expect(h.use("pat", "sewing table", "sew mask")).toContain("40s remaining");
  h.tick(31);
  expect(h.use("pat", "mate", "drink")).toContain("drink");
  expect(h.tasks.current("pat")?.action).toBe("drink");
  h.tick(39);
  expect(h.use("pat", "sewing table", "sew mask")).toContain("30s remaining");
  h.tick(69);
  expect(h.audit().activity.errors).toEqual([]);
  expect(h.use("sam", "sofa", "rest for 2 min")).toContain("120s");
  h.tick(73);
  expect(h.hands("sam").take({ item: "cotton mask" })).toContain("You take");
  expect(h.tasks.current("sam")?.action).toBe("rest");
});
