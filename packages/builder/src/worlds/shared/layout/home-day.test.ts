import assert from "node:assert/strict";
import { test } from "vitest";
import type { HouseholdMeals, Person } from "@noopolis/model";
import { bedtimeOf, stayHomeActivity, worksAtHome } from "./home-day.ts";

const person = (id: string, laptop = false): Person => ({ id, name: id, role: "", story: "", goal: "", instructions: "", tools: [], teamIds: ["home"],
  ...(laptop && { items: [{ id: id + "-laptop", kind: "tool", label: "laptop", count: 1 }] }) });
// The usual hours of a household with nobody going out (home-meals.ts): breakfast 07:00, dinner 18:00.
const usual: HouseholdMeals = { breakfast: { kind: "breakfast", start: 420, end: 455 }, dinner: { kind: "dinner", start: 1080, end: 1125 } };

test("a household that stays home keeps a whole day: work, chores, meals together and the sofa only in the evening", () => {
  const members = [person("ana"), person("ben", true), person("cas")];
  assert.deepEqual(members.map(worksAtHome), [false, true, false]);
  const day = (index: number) => Array.from({ length: 1440 }, (_, m) => stayHomeActivity(members, index, m, usual));
  const [ana, ben, cas] = [day(0), day(1), day(2)];
  // Whoever has the laptop works; the first of the others cooks; all three eat together.
  assert.equal(ben[10 * 60], "work");
  assert.equal(ana[12 * 60 + 40], "stove");
  for (const m of [430, 13 * 60 + 10, 1100]) assert.deepEqual([ana[m], ben[m], cas[m]], ["eat", "eat", "eat"]);
  for (const [name, list] of [["ana", ana], ["ben", ben], ["cas", cas]] as const) {
    const awake = list.filter((a) => a !== "sleep" && a !== "nap"), sofa = list.flatMap((a, m) => a === "sofa" || a === "game" || a === "meme" || a === "laugh" ? [m] : []);
    assert.ok(sofa.every((m) => m >= 19 * 60), name + " keeps off the sofa by day");
    assert.ok(sofa.length <= awake.length * .3, `${name}: ${sofa.length} of ${awake.length}`);
    assert.ok(new Set(awake).size >= 7, name + " does many things: " + [...new Set(awake)].join());
    assert.equal(list[bedtimeOf(usual) + 5], "sleep");
  }
  // Two members never wash at the one basin at once.
  assert.ok(ana.every((a, m) => a !== "bath" || cas[m] !== "bath"));
});

test("a household's moments at the window come first", () => {
  const members = [person("ana", true), person("ben")];
  const moments = [{ at: "18:30", minutes: 5, act: "applaud" as const }];
  assert.deepEqual([0, 1].map((i) => stayHomeActivity(members, i, 18 * 60 + 32, usual, moments)), ["applaud", "applaud"]);
  assert.notEqual(stayHomeActivity(members, 0, 18 * 60 + 36, usual, moments), "applaud");
});
