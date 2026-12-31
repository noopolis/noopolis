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

it("keeps dated work alongside earlier proposals across later talk and a room change", async () => {
  const { world, agents, clock, view, autonomy } = setup();
  const actor = agents.find(a => a.id === "diego");
  if (!actor) throw Error("Missing actor");
  const me = world.of(actor.id);
  me.spot = "kitchen";
  const finish = "Finished: check fridge at the fridge.";
  world.log("say", { agent: actor.id, text: "Let's check the fridge." });
  world.log("task_end", { agent: actor.id, action: "check fridge", place: "flat", prop: "fridge", status: "completed" });
  me.notes.push(finish);
  const prompt = async () => {
    const parts = wakeParts(world.wakeInput(actor.id, { reach: [], posts: [], messages: 0 }));
    me.notes = [];
    const { situation } = sensedSituation(parts, world, actor, view);
    await autonomy.enrichWake(actor, parts, "", "");
    return [situation, ...[false, true, { anchorEvery: 4, structured: true }].map(mode => autonomy.formatDeltaWake(actor, parts, "", mode))];
  };
  for (const text of await prompt()) {
    expect(text.split(finish)).toHaveLength(2);
    expect(text).not.toContain("you completed “check fridge”");
    expect(text).toMatch(/Let's check the fridge\.[\s\S]*Finished: check fridge/);
  }
  Object.assign(clock, { time: "08:03", minute: 483 });
  me.spot = "living room";
  world.log("say", { agent: actor.id, text: "I'll see you in a bit." });
  me.heard.push({ line: "q", text: "Any juice?", who: "Lucía", speaker: null, called: true, band: "clear",
    place: "flat", minute: 483, read: false });
  const texts = await prompt();
  for (const text of texts) {
    expect(text).toMatch(/Let's check the fridge\..*08:00 you completed “check fridge” at Vega Flat.*I'll see you in a bit/);
    expect(text).not.toContain(finish);
  }
  for (const text of texts.slice(1)) expect(text).toContain("Any juice?");
  expect(recentExperience(world, actor.id, 486)).not.toContain("completed “check fridge”");
  expect(recentExperience(world, "lucia", 483)).not.toContain("completed “check fridge”");
});

it("keeps the last two completed tasks without promoting interruptions or carrying them across sessions", () => {
  const { world, view } = setup();
  Object.assign(view, { tick: 21, simSecondsPerTick: 2 });
  for (const [action, status] of [["write list", "completed"], ["open", "completed"], ["read", "interrupted"], ["get snack", "completed"]]) {
    world.log("task_end", { agent: "alma", place: "flat", action, prop: action === "open" ? "window" : "table", status });
  }
  const past = () => recentExperience(world, "alma", 485);
  view.tick = 171;
  expect(past()).toMatch(/you completed “open window”.*you completed “get snack”/);
  expect(past()).not.toMatch(/write list|read/);
  for (const tick of [172, 20]) {
    view.tick = tick;
    expect(past()).toBe("");
  }
  view.tick = 171;
  world.log("session", {});
  expect(past()).toBe("");
});

it("withdraws only the matching completed operation from the recap once per notice", () => {
  const { world } = setup();
  const record = (prop: string) => world.log("task_end", { agent: "lucia", action: "open", prop, status: "completed" });
  const note = "Finished: open at the window.";
  record("cello case");
  record("window");
  expect(recentExperience(world, "lucia", 480, [], [note])).toBe("08:00 you completed “open cello case”");
  record("window");
  expect(recentExperience(world, "lucia", 480, [], [note])).toBe("08:00 you completed “open window”");
  expect(recentExperience(world, "lucia", 480, [], [note, note])).toBe("");
});
