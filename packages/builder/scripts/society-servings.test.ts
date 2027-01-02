import { auditBehavior, buildBehaviorTrace, type Item } from "@noopolis/model";
import { expect, it } from "vitest";
import { setup } from "./society-autonomy-fixture.ts";
import { handoffTools } from "./society-handoff.ts";
import { createPantrySystem } from "./society-pantry.ts";
import { canPrepare, inUse, laidOut, seats, servings } from "./society-servings.ts";
import { createTasks, observeTaskEnd } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";

const book: Item = { id: "novel", kind: "tool", label: "novel", count: 1 };
function home(items?: Item[]) {
  const pantry = createPantrySystem({ homes: ["flat"], seed: "home", log: (action, fields) => { run.world.log("pantry", { action, ...fields }); } });
  const run = setup(items, () => pantry.shelf);
  const { world, view } = run;
  for (const food of ["vegetables", "lentils", "pasta", "eggs", "flour", "bread", "fruit", "milk"]) while (pantry.consume("flat", food)) { /* empty */ }
  const eaten: [string, number][] = [];
  const tasks = createTasks(world, observeTaskEnd(world, () => {}, () => {},
    (id, _thing, action, _task, fraction) => { if (action === "eat") eaten.push([id, fraction ?? 1]); }, pantry.settle, () => ""));
  let now = 0;
  const time = (sec: number): string[] => {
    const done: string[] = [];
    view.simSecondsPerTick = 1;
    do { now = Math.min(sec, now + 1); view.tick = view.simTimeSec = now; done.push(...tasks.advance(now)); } while (now < sec);
    return done;
  };
  time(0);
  const at = (id: string, spot: string) => { world.of(id).spot = spot; };
  for (const id of ["lucia", "diego", "alma"]) at(id, "kitchen");
  const use = (id: string, thing: string, action: string) => useThing(world, id, thing, action, () => {}, {
    checkHomeAction: tasks.occupied, reservePantry: (_id, place, what, task, portions) => pantry.claim(place, what, task, portions),
    onHomeAction: task => { tasks.start({ ...task, startedSec: world.seconds() }); } });
  const hands = (id: string) => handoffTools({ world, interruptTask: tasks.interrupt, acted() {}, wake() {} }, id, (p, key) => String((p as Record<string, unknown>)[key] ?? ""));
  const holds = (id: string) => world.of(id).items.map(i => i.label + " " + i.count);
  const audit = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: world.seconds() + 1, simSecondsPerTick: 1 }));
  return { ...run, pantry, tasks, time, at, use, hands, holds, eaten, audit };
}

it("one pot gives the portions that were cooked, each can be carried, handed over and eaten, and then it is gone", () => {
  const h = home();
  h.pantry.restock("flat", [{ label: "fresh vegetables", count: 3 }]);
  expect(h.use("lucia", "stove", "cook 4 portions")).toBe("There is not enough of one food for 4 portions. The most is 3.");
  expect(h.use("lucia", "stove", "cook 3 portions")).toBe("You start to cook at the stove (240s).");
  expect(servings(h.world, "diego")).toEqual([]);
  h.time(240);
  const plate = "plate of cooked vegetables";
  expect(servings(h.world, "diego")).toEqual([{ kind: "meal", item: plate, portions: 3 }]);
  expect(h.world.targets("diego").fields["take.item"]).toContain(plate);
  expect(h.pantry.stockOf("flat")?.vegetables).toBe(0);

  expect(h.hands("diego").take({ item: plate })).toBe("You take " + plate + ".");
  expect(h.hands("diego").hand({ item: plate, to: "@alma" })).toContain("You hold out");
  expect(laidOut(h.world, "lucia")).toEqual([]);
  expect(laidOut(h.world, "alma")).toEqual([plate]);
  expect(h.hands("alma").take({ item: plate })).toContain("You take " + plate + " from Diego Ruiz");
  expect(h.use("lucia", "table", "eat")).toContain("You start to eat");
  expect(servings(h.world, "diego")).toEqual([{ kind: "meal", item: plate, portions: 1 }]);

  h.at("alma", "living room");
  expect(h.use("alma", plate, "eat")).toContain("You start to eat the " + plate);
  expect(h.use("alma", plate, "eat")).toBe("You are already eating that.");
  const meal = h.tasks.current("alma");
  h.time(240 + (meal?.durationSec ?? 0));
  expect(h.holds("alma")).toEqual([]);
  expect(h.eaten.filter(([id]) => id === "alma")).toEqual([["alma", 1]]);
  h.time(3600);
  expect(servings(h.world, "diego")).toEqual([{ kind: "meal", item: plate, portions: 1 }]);
  const { portions, storage, activity } = h.audit();
  expect([portions.errors, storage.errors, activity.errors]).toEqual([[], [], []]);
});

it("keeps the rest of an interrupted plate", () => {
  const h = home();
  h.pantry.restock("flat", [{ label: "dried lentils", count: 1 }]);
  h.use("lucia", "stove", "cook");
  h.time(180);
  h.hands("lucia").take({ item: "plate of cooked lentils" });
  h.use("lucia", "plate of cooked lentils", "eat");
  const total = h.tasks.current("lucia")?.durationSec ?? 0;
  h.time(280);
  h.tasks.interrupt("lucia", "moved");
  expect(h.holds("lucia")).toEqual(["plate of cooked lentils 1"]);
  expect(h.use("lucia", "plate of cooked lentils", "eat")).toContain("(" + (total - 100) + "s remaining from before)");
});

it("a taken portion cannot be promised twice, and a package keeps its own name", () => {
  const h = home();
  h.pantry.restock("flat", [{ label: "fresh vegetables", count: 2, kind: "goods", id: "veg" }], { taskId: "unpack", agent: "lucia" });
  h.use("lucia", "stove", "cook");
  h.time(180);
  expect(h.use("diego", "table", "eat")).toContain("You start to eat");
  expect(servings(h.world, "lucia")).toEqual([]);
  expect(h.hands("lucia").take({ item: "plate of cooked vegetables" })).not.toContain("You take");
  expect(h.hands("lucia").take({ item: "fresh vegetables" })).toBe("You take fresh vegetables from the pantry.");
});

it("an empty tin and a claimed last portion show in the kitchen only", () => {
  const h = home();
  while (h.pantry.consume("flat", "yerba")) { /* empty */ }
  h.pantry.restock("flat", ["bread"]);
  const can = (action: string) => canPrepare(h.world, "diego", action);
  expect([can("make mate"), can("make tea"), can("eat"), can("cook"), can("wash hands")]).toEqual([false, true, true, false, undefined]);
  h.pantry.restock("flat", [{ label: "dried lentils", count: 2 }]);
  expect([can("cook"), can("cook 2 portions"), can("cook 3 portions")]).toEqual([true, true, false]);
  h.use("lucia", "table", "eat");
  expect(can("eat")).toBe(false);
  h.at("diego", "living room");
  expect(can("eat")).toBeUndefined();
});

it("a hot drink is a number of cups", () => {
  const h = home();
  h.use("lucia", "kettle", "make tea");
  h.time(75);
  expect(servings(h.world, "alma")).toEqual([{ kind: "drink", item: "tea", portions: 4 }]);
  h.use("alma", "kettle", "pour cup");
  h.time(95);
  expect(servings(h.world, "alma")).toEqual([{ kind: "drink", item: "tea", portions: 3 }]);
  h.at("alma", "living room");
  expect(servings(h.world, "alma")).toEqual([]);
});

it("names who uses a thing, only to somebody in the same room, until they stop", () => {
  const h = home();
  h.use("lucia", "kettle", "make tea");
  expect(inUse(h.world, "diego", "kettle")).toEqual({ thing: "kettle", by: "lucia", taskId: h.tasks.current("lucia")?.taskId, untilSec: 75 });
  expect(inUse(h.world, "lucia", "kettle")).toBeUndefined();
  expect(h.world.workInSight("diego").entries).toMatchObject([{ agent: "lucia", thing: "kettle", action: "make tea" }]);
  h.at("diego", "living room");
  expect(inUse(h.world, "diego", "kettle")).toBeUndefined();
  h.at("diego", "kitchen");
  h.time(75);
  expect(inUse(h.world, "diego", "kettle")).toBeUndefined();
});

it("seats fill up and free again", () => {
  const h = home([book]);
  for (const id of ["lucia", "diego", "alma"]) h.at(id, "living room");
  expect(seats(h.world, "lucia")).toEqual([{ thing: "sofa", seats: 3, free: 3, takenBy: [] }]);
  h.use("lucia", "book", "read");
  h.use("diego", "sofa", "rest");
  expect(seats(h.world, "alma")).toEqual([{ thing: "sofa", seats: 3, free: 1, takenBy: ["lucia", "diego"] }]);
  h.at("alma", "kitchen");
  expect(seats(h.world, "alma")).toEqual([{ thing: "table", seats: 4, free: 4, takenBy: [] }]);
  h.where.nico = { place: "flat", moving: false };
  h.where.alma = { place: "flat", moving: false };
  h.at("nico", "living room");
  h.at("alma", "living room");
  h.use("alma", "sofa", "rest");
  expect(h.use("nico", "sofa", "rest")).toBe("Every seat at the sofa is taken by Lucía Vega, Diego Ruiz, and Alma Ruiz.");
  h.tasks.interrupt("diego", "gets up");
  expect(h.use("nico", "sofa", "rest")).toContain("You start to rest");
});

it("everybody who lives in a home has an own place to sleep, and a guest does not take it", () => {
  const h = home(), people = ["lucia", "diego", "alma"];
  for (const id of people) h.at(id, "bedroom");
  h.where.nico = { place: "flat", moving: false };
  h.at("nico", "bedroom");
  expect(h.use("nico", "bed", "lie down")).toBe("The bed belongs to the people who live here.");
  for (const id of people) expect(h.use(id, "bed", "lie down")).toContain("You start to lie down");
  expect(seats(h.world, "alma")).toEqual([{ thing: "bed", seats: 3, free: 0, takenBy: people }]);
});

it("a book in the hand can be read away from home", () => {
  const h = home([book]);
  h.where.lucia = { place: "shop", moving: false };
  h.at("lucia", "table");
  expect(h.world.targets("lucia").dependent?.["use.action"]?.options.book).toContain("read");
  expect(h.use("lucia", "novel", "read")).toContain("You start to read");
  expect(h.time(30)).toEqual([]);
  expect(h.tasks.current("lucia")).toMatchObject({ place: "shop", room: "", action: "read" });
  h.where.diego = { place: "shop", moving: false };
  expect(h.use("diego", "book", "read")).toBe("There is no book here.");
  expect(h.use("lucia", "sofa", "read")).toBe("There is no sofa here.");
});
