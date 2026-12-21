import assert from "node:assert/strict";
import { test } from "vitest";
import { householdMeals, mealAt } from "./home-meals.ts";
import { teamFields } from "./model.ts";
import type { Person, Society, Team } from "./schema.ts";
import { tripsOf } from "./whereabouts.ts";

const place = (id: string, name: string, extra: Partial<Team> = {}): Team => ({ ...teamFields(id, name, "jordaan", "gold"), ...extra });
const member = (id: string, teamIds: string[], extra: Partial<Person> = {}): Person =>
  ({ id, name: id + " Smit", role: "", story: "", goal: "", instructions: "", tools: [], teamIds, ...extra });
// The Smit family: two parents at an office, a teen and a child at school, a bakery and a cafe nearby.
const smits = (): Society => ({
  id: "town", name: "Town", description: "", relations: [], teams: [
    { ...teamFields("jordaan", "Jordaan"), mapSymbol: "district" },
    place("smit", "Smit family", { groupType: "Household", mapSymbol: "house" }),
    place("office", "Canal Office", { groupType: "Organization" }),
    place("school", "Jordaan Primary School", { groupType: "Organization" }),
    place("bakery", "Jordaan Bakery", { groupType: "Organization" }),
    place("cafe", "Café Pieper", { groupType: "Organization" }),
  ],
  people: [member("gijs", ["smit", "office"]), member("lieke", ["smit", "office"]),
    member("stijn", ["smit", "school"], { age: 14 }), member("sem", ["smit", "school"], { age: 8 })],
});
const minute = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
/** Where a person is by its day at `at`: home before its first leg, else where its last leg took it. */
const where = (s: Society, person: Person, at: number): string => {
  let here = "smit";
  for (const leg of tripsOf(s, person)) if (minute(leg.departure) <= at) here = minute(leg.departure) + leg.minutes <= at ? leg.to : "on the way";
  return here;
};

test("a family eats breakfast and dinner together at home, between its days out", () => {
  const s = smits(), meals = householdMeals(s).get("smit");
  assert.ok(meals, "the household keeps meals");
  for (const meal of [meals.breakfast, meals.dinner]) {
    assert.ok(meal.end > meal.start);
    for (let at = meal.start; at < meal.end; at += 5)
      for (const person of s.people) assert.equal(where(s, person, at), "smit", person.name + " is home for " + meal.kind + " at " + at);
  }
  assert.equal(mealAt(meals, meals.breakfast.start)?.kind, "breakfast");
  assert.equal(mealAt(meals, meals.dinner.end), undefined);
  assert.ok(meals.breakfast.start >= 6 * 60 && meals.dinner.start >= 18 * 60, "breakfast in the morning, dinner in the evening");
});

test("a household that keeps its own hours sits down at them", () => {
  const s = smits(), home = s.teams.find((team) => team.id === "smit")!;
  home.homeDay = { breakfast: "08:00", dinner: "21:15" };
  const meals = householdMeals(s).get("smit")!;
  assert.deepEqual([meals.breakfast.start, meals.dinner.start], [480, 1275]);
  assert.equal(mealAt(meals, 1290)?.kind, "dinner");
});
