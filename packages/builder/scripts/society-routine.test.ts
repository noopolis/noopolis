import { expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { sensedSituation } from "./society-turn-evidence.ts";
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

it("remembers just the diner's last finished serving after moving, without counting a pause or double announcing it", () => {
  const { world, clock, where } = setup();
  const meal = { agent: "alma", action: "eat", status: "completed", place: "flat", room: "kitchen" };
  Object.assign(clock, { time: "23:42", minute: 1422 });
  world.log("task_end", meal);
  Object.assign(clock, { time: "23:58", minute: 1438 });
  world.log("task_end", { ...meal, resumedFrom: "interrupted" });
  expect(recentExperience(world, "alma", 1438, [], ["Finished: eat at the table."])).not.toMatch(/finished eat/);
  Object.assign(clock, { time: "00:03", minute: 3 });
  world.log("task_end", { ...meal, status: "interrupted" });
  world.log("task_end", { ...meal, agent: "lucia" });
  where.alma = { place: "shop", moving: false };
  for (let i = 0; i < 8; i++) world.log("take", { agent: "alma", item: "bread", place: "shop" });
  const past = recentExperience(world, "alma", 13);
  expect(past.match(/\d\d:\d\d you finished eating/g)).toEqual(["23:58 you finished eating"]);
  expect(recentExperience(world, "diego", 13)).not.toMatch(/finished eat/);
  expect(recentExperience(world, "alma", 58)).toContain("23:58 you finished eating");
  expect(recentExperience(world, "alma", 59)).not.toContain("finished eating");
});

it("keeps the meal visible to both deliberation and the subsequent decision through later questions", async () => {
  const { view, agents, world, clock, autonomy } = setup();
  const diner = agents.find(a => a.id === "alma");
  if (!diner) throw Error("Missing diner");
  const me = world.of(diner.id);
  me.spot = "kitchen";
  const finish = "Finished: eat at the table.";
  world.log("task_end", { agent: diner.id, action: "eat", status: "completed" });
  me.notes.push(finish);
  const prompt = async () => {
    const parts = wakeParts(world.wakeInput(diner.id, { reach: [], posts: [], messages: 0 }));
    me.notes = [];
    const { situation } = sensedSituation(parts, world, diner, view);
    await autonomy.enrichWake(diner, parts, "", "");
    return [situation, autonomy.formatDeltaWake(diner, parts, "", true), autonomy.formatDeltaWake(diner, parts, "", false)];
  };
  for (const text of await prompt()) {
    expect(text).toContain(finish);
    expect(text).not.toContain("you finished eating");
  }
  me.spot = "living room";
  Object.assign(clock, { time: "08:08", minute: 488 });
  me.heard.push({ line: "q", text: "Did you eat?", who: "Lucía", speaker: null, called: true, band: "clear",
    place: "flat", minute: 488, read: false });
  const texts = await prompt();
  for (const text of texts) expect(text).toContain("08:00 you finished eating");
  for (const text of texts.slice(1)) expect(text).toContain("Did you eat?");
});
