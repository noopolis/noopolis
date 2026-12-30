import { expect, it } from "vitest";
import { wakeParts } from "@noopolis/model";
import { setup } from "./society-autonomy-fixture.ts";
import { groundedSituation } from "./society-turn-evidence.ts";

function waiting(prop: string, action: string, goal: string) {
  const scene = setup(), { world, view, autonomy } = scene;
  const room = prop === "cello case" || prop === "sewing table" ? "living room" : "kitchen";
  view.simTimeSec = 0;
  for (const who of ["lucia", "diego", "alma"]) world.of(who).spot = room;
  const location = { prop, place: "flat", room };
  autonomy.startTask("diego", action, 75, 0, { ...location, taskId: "one" });
  expect(world.workInSight("lucia").notes[0]).toContain("You can wait for the " + prop + ".");
  autonomy.noteOutcome("lucia", 0, false, false, goal);
  view.simTimeSec = 75;
  return { ...scene, location };
}

it.each([
  ["cello case", "practice", "cello case"], ["sewing table", "hem", "The sewing-table."],
  ["kettle", "make mate", "kettle"], ["stove", "cook", "wait for the stove to be free"],
])("signals the person waiting for %s when visible use ends", (prop, action, goal) => {
  const { world, view, autonomy } = waiting(prop, action, goal);
  autonomy.advanceTasks();
  expect(world.of("lucia").notes).toContain("Diego Ruiz stopped using the " + prop + ".");
  expect(world.of("alma").notes).toEqual([]);
  expect(autonomy.selectWakes(1, new Set()).some(p => p.id === "lucia")).toBe(false);
  view.simTimeSec = 91;
  expect(autonomy.selectWakes(2, new Set()).some(p => p.id === "lucia")).toBe(true);
  expect(autonomy.selectWakes(3, new Set()).some(p => p.id === "lucia")).toBe(false);
});

it("the previous user can start again before the waiter sees the prompt", () => {
  const { world, autonomy, view, agents, location } = waiting("kettle", "make coffee", "kettle");
  autonomy.advanceTasks();
  autonomy.startTask("diego", "pour cup", 20, 1, { ...location, taskId: "second" });
  view.simTimeSec = 82;
  const actor = agents.find(p => p.id === "lucia");
  if (!actor) throw Error("Missing fixture actor");
  const parts = wakeParts(world.wakeInput("lucia", { reach: [], posts: [], messages: 0 }));
  const prompt = groundedSituation(parts, world, actor, view);
  expect(parts.news.join(" ")).toContain("Diego Ruiz stopped using the kettle.");
  expect(prompt).toContain("Diego Ruiz is using the kettle to pour cup.");
  expect(parts.news.join(" ")).not.toContain("The kettle is free.");
  expect(world.targets("lucia").fields["use.thing"]).not.toContain("kettle");
});

it("partial names, unrelated words, sleeping and leaving the room do not reveal work ending", () => {
  for (const why of ["case", "showcase", "cello cases", "sleep", "leave"]) {
    const { world, where, autonomy } = waiting("cello case", "practice", ["sleep", "leave"].includes(why) ? "cello case" : why);
    if (why === "sleep") where.lucia = { place: "flat", moving: false, sleeping: true };
    if (why === "leave") world.of("lucia").spot = "bedroom";
    autonomy.advanceTasks();
    expect(world.of("lucia").notes, why).toEqual([]);
  }
});
