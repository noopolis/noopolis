import { expect, test } from "vitest";
import { dishWork } from "./personal-dishes.ts";
import { societyFixture } from "./personal-life-fixture.ts";
import { CARRY, WASH, dishLine, dishesEnd, dishesSeen, leaveDish } from "./society-dishes.ts";
import { rulesOf } from "./society-rules.ts";
import type { AgentMindSpec } from "./society-bodies.ts";
import type { HomeTask } from "./society-task-state.ts";
import type { Persona } from "./personal-types.ts";

const persona = (diligence: number): Persona => ({ sociability: .5, diligence, openness: .5, habit: "tea", tastes: {} });
const home = () => societyFixture("I want a calm day.");
const task = (h: ReturnType<typeof home>, agent: string, action: string, room = "kitchen") => ({ agent, taskId: "t", place: "flat", room, prop: "table", action, startedSec: h.w.seconds(), durationSec: 60 }) as HomeTask;
const worth = (h: ReturnType<typeof home>, spec: AgentMindSpec, diligence = .5, tired = 0) => dishWork(spec, persona(diligence), () => .5)(h.w, h.w.zoneOf(spec.id)!, tired)?.why.reduce((n, w) => n + w[1], 0) ?? NaN;

test("a plate stays where it was used, everybody in that room sees it, and only washing takes it away", () => {
  const h = home();
  dishesEnd(h.w, task(h, "Sam", "eat"));
  h.w.of("Sam").spot = "living room";
  leaveDish(h.w, "Sam", "cup");
  expect(dishLine(dishesSeen(h.w, "Alex"))).toEqual(["dirty dishes (1 plate)"]);
  expect(h.w.wakeInput("Alex", { reach: [], posts: [], messages: 0 }).things).toContain("dirty dishes (1 plate)");
  expect(dishesSeen(h.w, "Sam").map(d => d.what)).toEqual(["cup"]);
  h.later(60);
  dishesEnd(h.w, task(h, "Sam", CARRY, "living room"));
  expect(dishesSeen(h.w, "Sam")).toEqual([]);
  expect(dishesSeen(h.w, "Alex").length).toBe(2);
  const wash = task(h, "Alex", WASH);
  h.later(30);
  leaveDish(h.w, "Alex", "cup");
  dishesEnd(h.w, wash);
  expect(dishesSeen(h.w, "Alex").map(d => d.of)).toEqual(["Alex"]);
  expect(h.w.record.filter(e => e.kind === "dish-clean")).toMatchObject([{ agent: "Alex", count: 2, of: ["Sam", "Sam"] }]);
});
test("whether somebody clears it depends on order, tiredness, whose it is and whose home it is, and a child rarely does", () => {
  const h = home();
  leaveDish(h.w, "Sam", "plate");
  const base = worth(h, h.a, .8);
  expect(base).toBeGreaterThan(worth(h, h.a, .3));
  expect(base).toBeGreaterThan(worth(h, h.a, .8, .7));
  expect(worth(h, h.b, .8)).toBeGreaterThan(base);
  expect(worth(h, { ...h.a, home: "elsewhere" }, .8)).toBeLessThan(base);
  expect(worth(h, { ...h.a, age: 8 }, .8)).toBeLessThan(base - 2);
  leaveDish(h.w, "Sam", "plate");
  expect(worth(h, h.a, .8)).toBeGreaterThan(base);
});
test("the own mind knows only what it saw: it goes back for own dishes and stops when somebody is at it", () => {
  const h = home(), look = dishWork(h.a, persona(.5), () => .5);
  leaveDish(h.w, "Alex", "plate");
  expect(look(h.w, "kitchen", 0)).toMatchObject({ room: "kitchen", label: WASH });
  h.w.activeTasks.set("Sam", task(h, "Sam", WASH));
  expect(look(h.w, "kitchen", 0)).toBeUndefined();
  h.w.of("Alex").spot = "living room";
  dishesEnd(h.w, task(h, "Sam", WASH));
  expect(look(h.w, "living room", 0)?.room).toBe("kitchen");
  h.w.of("Alex").spot = "kitchen";
  expect(look(h.w, "kitchen", 0)).toBeUndefined();
  h.w.of("Alex").spot = "living room";
  expect(look(h.w, "living room", 0)).toBeUndefined();
});
test("older recordings know no dishes that stand around", () => {
  expect([rulesOf().dishes, rulesOf(43).dishes]).toEqual([true, false]);
});
