import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { recentExperience } from "./society-continuity.ts";
import { matchHomeProp } from "./society-home-rooms.ts";
import { workChoices } from "./society-work-progress.ts";

it("allows a different pace without treating an interrupted wash as a completed or paused one", () => {
  const { world } = setup();
  const work = { action: "brush teeth", prop: "sink", room: "bathroom", place: "flat" };
  const period = (agent: string) => world.workProgress.begin({ ...work, agent }, 700, 90, false);
  const first = period("lucia");
  expect(first.durationSec).toBeGreaterThanOrEqual(90);
  expect(first.durationSec).toBeLessThanOrEqual(180);
  expect(new Set(["lucia", "diego", "alma", "nico"].map(id => period(id).durationSec)).size).toBeGreaterThan(1);
  world.workProgress.pause({ ...work, agent: "lucia", startedSec: 620, taskId: "x", durationSec: first.durationSec }, 640);
  expect(period("lucia")).toEqual(first);
  expect(world.workProgress.begin({ ...work, agent: "lucia" }, 750, 120, true)).toEqual({ durationSec: 120, timing: "choice" });
  for (const [action, prop] of [["brush teeth", "sink"], ["take shower", "shower"]] as const)
    for (const opt of workChoices(action)) expect(matchHomeProp("bathroom", prop, opt)).toMatchObject({ ok: true, selected: action !== opt });
  expect(matchHomeProp("bathroom", "sink", "brush teeth for 6 min")).toMatchObject({ ok: false });
  expect(matchHomeProp("bathroom", "shower", "take shower for 31 min")).toMatchObject({ ok: false });
  expect(matchHomeProp("bathroom", "sink", "wash hands for 2 min")).toMatchObject({ ok: false });
});

it("keeps only the actor's own recent completions through other events and across midnight", () => {
  const { world, clock } = setup();
  clock.minute = 1438;
  const done = { agent: "alma", action: "brush teeth", status: "completed", place: "flat" };
  world.log("task_end", { ...done, agent: "diego", action: "take shower" });
  world.log("task_end", { ...done, action: "wash face", status: "interrupted" });
  world.log("task_end", done);
  world.log("task_end", done);
  for (let i = 0; i < 7; i++) world.log("task_end", { ...done, action: "wash hands" });
  const earlier = recentExperience(world, "alma", 20);
  expect(earlier.match(/finished brush teeth/g)).toHaveLength(1);
  expect(earlier).not.toMatch(/wash face|take shower/);
  expect(recentExperience(world, "diego", 20)).not.toContain("brush teeth");
  expect(recentExperience(world, "alma", 29)).not.toContain("brush teeth");
});
