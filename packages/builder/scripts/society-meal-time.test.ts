import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { createPantrySystem } from "./society-pantry.ts";
import { createTasks, observeTaskEnd } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { mealSeconds } from "./society-work-progress.ts";

function kitchen() {
  const { world, view } = setup();
  const fractions: number[] = [], consumed: unknown[] = [];
  const pantry = createPantrySystem({ homes: ["flat"], seed: "meal",
    log: (kind, fields) => {
      if (kind === "pantry-consumed") consumed.push(fields);
      if (fields.taskId) world.log("pantry", { action: kind, ...fields });
    } });
  for (const food of ["fruit", "bread", "milk"]) while (pantry.consume("flat", food)) { /* empty */ }
  pantry.restock("flat", [{ label: "bread", count: 1 }]);
  consumed.length = 0;
  const tasks = createTasks(world, observeTaskEnd(world, () => {}, () => {},
    (_id, _thing, action, _task, fraction) => { if (action === "eat") fractions.push(fraction ?? 1); }, pantry.settle, () => ""));
  const time = (sec: number) => {
    view.tick = view.simTimeSec = sec;
    view.simSecondsPerTick = 1;
    return tasks.advance(sec);
  };
  time(0);
  const eat = (id: string, requested = "eat") => {
    world.of(id).spot = "kitchen";
    return useThing(world, id, "table", requested, () => {}, {
      checkHomeAction: tasks.occupied, reservePantry: (_agent, place, action, taskId) => pantry.claim(place, action, taskId),
      onHomeAction(task) {
        tasks.start({ ...task, startedSec: world.seconds() });
      },
    });
  };
  return { time, world, tasks, eat, fractions, consumed };
}

it("uses a repeatable individual pace, taking account of a nearby departure without deciding to go", () => {
  const pace = (id: string) => mealSeconds("meal", id, 450);
  const times = ["lucia", "diego", "alma"].map(pace);
  expect(times.every(t => t >= 480 && t <= 900)).toBe(true);
  expect(new Set(times).size).toBeGreaterThan(1);
  const plan = { home: "flat", day: [{ at: 451, to: "flat" }, { at: 455, to: "shop" }] };
  expect(mealSeconds("meal", "lucia", 450.5, plan)).toBe(270);
  expect(mealSeconds("meal", "lucia", 454.98, plan)).toBe(180);
  expect(mealSeconds("meal", "lucia", 456, plan)).toBe(times[0]);
  const { world, eat, tasks, time } = kitchen();
  world.of("lucia").spot = "kitchen";
  const available = () => world.targets("lucia").dependent?.["use.action"]?.options?.table ?? [];
  expect(available()).toContain("eat for 5 min");
  expect(eat("lucia")).toContain("You start");
  expect(available()).not.toContain("eat for 5 min");
  expect(eat("lucia", "eat for 5 min")).toContain("already doing that");
  expect(tasks.current("lucia")?.durationSec).toBe(mealSeconds("auto-test", "lucia", 480));
  time(25);
  tasks.interrupt("lucia", "paused");
  expect(available()).toContain("eat");
  expect(eat("lucia")).toContain("remaining from before");
});

it("takes only one portion and credits only time actually eaten across two breaks", () => {
  const { world, time, tasks, eat, fractions, consumed } = kitchen();
  expect(eat("lucia", "eat for 10 min")).toContain("600s");
  expect(eat("diego")).toContain("No free portion");
  time(150);
  tasks.interrupt("lucia", "doorbell");
  expect(fractions).toEqual([0.25]);
  expect(consumed).toHaveLength(1);
  time(170);
  expect(eat("diego")).toContain("No free portion");
  expect(eat("lucia", "eat for 10 min")).toContain("No free portion");
  expect(eat("lucia")).toContain("450s remaining");
  time(320);
  tasks.interrupt("lucia", "got up");
  time(330);
  expect(eat("lucia")).toContain("300s remaining");
  expect(time(629)).toEqual([]);
  expect(time(630)).toEqual(["lucia"]);
  expect(fractions).toEqual([0.25, 0.25, 0.5]);
  expect(consumed).toHaveLength(1);
  expect(eat("lucia")).toContain("No free portion");
  const trace = buildBehaviorTrace({ worldEvents: world.record, durationSec: 640, simSecondsPerTick: 1 });
  const { activity } = auditBehavior(trace);
  expect(activity.errors).toEqual([]);
  expect(auditBehavior(trace).portions).toMatchObject({ errors: [], claims: [{ item: "bread", consumed: 1, explicit: true }] });
  expect(activity.durations[0]).toMatchObject({ choice: { n: 1 }, remaining: { n: 2 }, completedActive: { p50: 600 } });
});

it("releases an untouched portion and never lets an old plate feed somebody else", () => {
  const { eat, tasks, time, fractions, consumed } = kitchen();
  eat("lucia");
  tasks.interrupt("lucia", "cancelled");
  expect(fractions).toEqual([]);
  expect(consumed).toEqual([]);
  expect(eat("diego")).toContain("You start");
  time(45);
  tasks.interrupt("diego", "left");
  expect(consumed).toHaveLength(1);
  time(1900);
  expect(eat("diego")).toContain("No free portion");
  expect(eat("lucia")).toContain("No free portion");
});

it("tells other diners what is still unclaimed at the table, including before the meal ends", () => {
  const pantry = createPantrySystem({ homes: ["flat"], seed: "dinner" });
  expect(pantry.reserve("flat", "cook", "cook")).toBeUndefined();
  pantry.settle("cook", true);
  expect(pantry.describe("flat", "kitchen")).toContain("1 prepared");
  expect(pantry.claim("flat", "eat", "first")).toEqual({ ingredient: "prepared" });
  expect(pantry.describe("flat", "kitchen")).not.toContain("ready to eat");
  expect(pantry.contents("flat")).toContain("prepared 0");
  expect(pantry.reserve("flat", "cook", "again")).toBeUndefined();
  pantry.settle("again", true);
  expect(pantry.describe("flat", "kitchen")).toContain("1 prepared");
  pantry.settle("first", false);
  expect(pantry.describe("flat", "kitchen")).toContain("2 prepared");
  expect(pantry.describe("flat", "bedroom")).toBe("");
});

it("keeps the last reserved serving out of immediate consumption and a fridge inspection", () => {
  const pantry = createPantrySystem({ homes: ["flat"], seed: "drink" });
  while (pantry.consume("flat", "tea")) { /* empty */ }
  pantry.restock("flat", ["tea"]);
  expect(pantry.claim("flat", "make tea", "kettle")).toEqual({ ingredient: "tea" });
  expect(pantry.consume("flat", "tea")).toBe(false);
  expect(pantry.stockOf("flat")?.tea).toBe(1);
  expect(pantry.contents("flat")).toContain("tea 0");
  expect(pantry.describe("flat", "kitchen")).toContain("in use");
  pantry.settle("kettle", false);
  expect(pantry.consume("flat", "tea")).toBe(true);
});

it("keeps a diner's partially eaten serving if an immediate interruption follows resuming", () => {
  const { world, time, tasks, eat, fractions, consumed } = kitchen();
  expect(eat("lucia", "eat for 10 min")).toContain("600s");
  time(120);
  tasks.interrupt("lucia", "doorbell");
  time(140);
  expect(eat("lucia")).toContain("480s remaining");
  tasks.interrupt("lucia", "another interruption");
  time(160);
  expect(eat("lucia")).toContain("480s remaining");
  expect(time(640)).toEqual(["lucia"]);
  expect(fractions).toEqual([0.2, 0.8]);
  expect(consumed).toHaveLength(1);
  const audit = auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: 641, simSecondsPerTick: 1 }));
  expect(audit.portions.errors).toEqual([]);
  expect(audit.activity.errors).toEqual([]);
});
