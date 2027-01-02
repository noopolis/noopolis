import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { chooseWait } from "./society-wait-clock.ts";

function working(action = "read", duration = 1200) {
  const { where, view, world, autonomy } = setup();
  view.simTimeSec = 0;
  where["nico"] = { place: "shop", activity: "work", moving: false };
  // Isolate one room and supply the actual decision that began work.
  autonomy.startTask("nico", action, duration);
  autonomy.noteOutcome("nico", 0, false, true);
  const now = (seconds: number, busy = false) => {
    view.simTimeSec = seconds;
    return autonomy.selectWakes(seconds, new Set(busy ? ["nico"] : [])).some(a => a.id === "nico");
  };
  return { view, world, autonomy, now, task: () => autonomy.tasks.current("nico") };
}

it.each(["read", "write", "use laptop", "watch", "draw", "sew mask", "practice"])(
  "can reconsider %s on an ordinary clock without touching the activity", action => {
    const { now, task, autonomy, world } = working(action);
    const original = task();
    expect(now(399)).toBe(false);
    expect(now(441, true)).toBe(false);
    expect(now(442)).toBe(true);
    expect(autonomy.wakeTiming("nico", 442)?.source).toBe("routine");
    expect(task()).toBe(original);
    expect(autonomy.tasks.description("nico", 442)).toContain("758s left");
    autonomy.noteOutcome("nico", 442, false, false);
    expect(now(443)).toBe(false);
    expect(now(883)).toBe(true);
    expect(task()).toBe(original);
    expect(world.record.filter(e => e.kind === "task_end" || e.kind === "say")).toEqual([]);
    autonomy.noteOutcome("nico", 883, false, false);
    expect(now(1200)).toBe(true);
    expect(autonomy.wakeTiming("nico", 1200)?.source).toBe("signal");
    expect(task()).toBeUndefined();
    expect(world.record.filter(e => e.kind === "task_end")).toMatchObject([{ status: "completed" }]);
  });

it("can voluntarily leave a project during a routine decision without completing the work", () => {
  const { now, task, autonomy, world } = working();
  expect(now(441)).toBe(true);
  autonomy.tasks.interrupt("nico", "left the place");
  expect(task()).toBeUndefined();
  now(1200);
  expect(world.record.filter(e => e.kind === "task_end")).toMatchObject([{ status: "interrupted" }]);
});

it.each(["10 minutes", "08:10"])("respects a chosen %s pause through work while permitting a direct call", wait => {
  const { now, task, autonomy, world, view } = working();
  chooseWait(world.of("nico"), view, wait);
  autonomy.noteOutcome("nico", 0, false, false, wait);
  expect(now(441)).toBe(false);
  autonomy.wake("nico", "called", 441);
  expect(now(461)).toBe(true);
  expect(autonomy.wakeTiming("nico", 461)?.source).toBe("signal");
  expect(task()?.startedSec).toBe(0);
});

it.each(["take shower", "cook", "wash hands", "eat", "rest"])("preserves the existing completion and attention policy for %s alone", action => {
  const { now, task } = working(action);
  expect(now(441)).toBe(false);
  expect(task()?.action).toBe(action);
  expect(now(1200)).toBe(true);
  expect(task()).toBeUndefined();
});
