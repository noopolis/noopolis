import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { matchHomeProp } from "./society-home-rooms.ts";
import { createTasks } from "./society-tasks.ts";
import { createWorkProgress } from "./society-work-progress.ts";
import { useThing } from "./society-use.ts";

function workbench() {
  const { world, view } = setup();
  const completed: string[] = [];
  const tasks = createTasks(world, (task, status) => { if (status === "completed") completed.push(task.action); });
  const place = world.places.get("flat");
  if (!place) throw Error("No home");
  place.setup.spots.push({ name: "sewing table", outside: false });
  for (const id of ["lucia", "diego"]) world.of(id).spot = "living room";
  const time = (sec: number) => {
    view.tick = sec;
    view.simTimeSec = sec;
    view.simSecondsPerTick = 1;
    return tasks.advance(sec);
  };
  const use = (who: string, thing: string, what: string) => useThing(world, who, thing, what, () => {}, {
    checkHomeAction: tasks.occupied,
    onHomeAction(agent, place, room, prop, action, durationSec, taskId) {
      tasks.start({ agent, place, room, prop, action, durationSec, taskId, startedSec: world.seconds() });
    },
  });
  time(0);
  return { time, world, tasks, completed, use };
}

it("preserves eighty seconds of sewing over a five second interruption without double effects", () => {
  const { time, use, completed, world, tasks } = workbench();
  expect(use("lucia", "sewing table", "sew mask")).toContain("180s");
  const original = tasks.current("lucia")?.taskId;
  time(80);
  expect(use("lucia", "window", "open")).toContain("5s");
  expect(completed).toEqual([]);
  const note = (id: string) => world.workProgress.describe(id, "flat", "living room", world.seconds());
  expect(note("diego")).toEqual([]);
  expect(note("lucia").join(" ")).toContain("100s left");
  time(85);
  expect(use("lucia", "sewing table", "sew mask")).toContain("100s remaining");
  expect(note("lucia")).toEqual([]);
  expect(tasks.current("lucia")).toMatchObject({ durationSec: 100, startedSec: 85 });
  expect(use("diego", "sewing table", "sew mask")).toMatch(/using/);
  expect(time(184)).toEqual([]);
  expect(time(185)).toEqual(["lucia"]);
  expect(time(186)).toEqual([]);
  expect(completed).toEqual(["open", "sew mask"]);
  const a = auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: 190, simSecondsPerTick: 1 }));
  expect(a.activity.errors).toEqual([]);
  expect(a.activity.timing).toMatchObject({ remaining: 1, default: 2 });
  expect(a.activity.tasks.at(-1)).toMatchObject({ resumedFrom: original, status: "completed", declaredSec: 100 });
  expect(a.review.taskRepetition.restarts).toMatchObject([{ linked: true, spentSec: 80, breakSec: 5, nextBudgetSec: 100 }]);
  expect(use("lucia", "sewing table", "sew mask")).toContain("180s");
});

it("lets the agent choose the length of a work period and keeps a real deadline for domestic effects", () => {
  const { time, world, tasks, completed, use } = workbench();
  const options = world.targets("lucia").dependent?.["use.action"]?.options;
  expect(options?.desk).toContain("use laptop for 15 min");
  expect(use("lucia", "desk", "use laptop for 11 minutes")).toContain("660s");
  expect(world.record.find(e => e.kind === "used")).toMatchObject({ action: "use laptop", timing: "choice", durationSec: 660 });
  time(120);
  tasks.interrupt("lucia", "stood up");
  expect(use("lucia", "desk", "use laptop for 5 min")).toContain("300s");
  time(419);
  expect(completed).toEqual([]);
  time(420);
  expect(completed).toEqual(["use laptop"]);
  for (const bad of ["read for 0 min", "read for 121 min", "read for -5 min", "read for 1.5 min"]) {
    expect(matchHomeProp("living room", "sofa", bad)).toMatchObject({ ok: false });
  }
  expect(matchHomeProp("kitchen", "table", "eat for 1 minute")).toMatchObject({ ok: true, selected: true, durationSec: 60 });
  expect(matchHomeProp("kitchen", "table", "eat for 61 minutes")).toMatchObject({ ok: false });
  expect(matchHomeProp("kitchen", "kettle", "make mate for 1 minute")).toMatchObject({ ok: false });
});

it("never carries work across people, locations, resets, stale plans or consumed goods", () => {
  const progress = createWorkProgress();
  const task = { agent: "a", place: "p", room: "kitchen", action: "cut cardboard", prop: "table", taskId: "1", startedSec: 50, durationSec: 90 };
  const start = (next: Partial<typeof task> = {}, at = 110) => progress.begin({ ...task, ...next }, at, 90, false);
  progress.pause(task, 95);
  for (const change of [{ agent: "b" }, { place: "q" }, { room: "living room" }, { prop: "desk" }, { action: "write list" }]) {
    expect(start(change).durationSec).toBe(90);
  }
  expect(start()).toMatchObject({ durationSec: 45, resumedFrom: "1" });
  expect(start().durationSec).toBe(90);
  for (const at of [20, 1896]) {
    progress.pause(task, 95);
    expect(start({}, at).durationSec).toBe(90);
  }
  progress.pause({ ...task, action: "cook" }, 95);
  expect(start({ action: "cook" }).durationSec).toBe(90);
  progress.pause(task, 95);
  progress.reset();
  expect(start().durationSec).toBe(90);
});

it("offers one due trip decision during long work and leaves the work running", () => {
  const { agents, view, autonomy } = setup();
  const lucia = agents.find(a => a.id === "lucia");
  if (!lucia) throw Error("No Lucía");
  lucia.day = [{ at: view.minute + 1, to: "shop" }];
  view.simTimeSec = 0;
  autonomy.startTask("lucia", "read", 1200);
  const next = (sec: number) => {
    view.simTimeSec = sec;
    return autonomy.selectWakes(sec, new Set()).map(a => a.id);
  };
  expect(next(0)).not.toContain("lucia");
  expect(next(10)).toContain("lucia");
  expect(next(20)).not.toContain("lucia");
  expect(autonomy.tasks.current("lucia")?.durationSec).toBe(1200);
});
