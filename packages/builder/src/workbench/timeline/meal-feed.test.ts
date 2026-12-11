import { test } from "vitest";
import assert from "node:assert/strict";
import { householdMeals, type Society } from "@noopolis/model";
import { createMealFeed } from "./meal-feed.ts";

// The Bakker household of two, nobody with a job: meals at the usual times.
function street(): Society {
  const person = (id: string, name: string) => ({ id, name, role: "", story: "", goal: "", instructions: "", teamIds: ["home"], tools: [] });
  return {
    id: "street", name: "Street", description: "", relations: [],
    teams: [{ id: "home", name: "Bakker household", parentId: null, color: "blue", description: "", mode: "swarm", dynamics: "", groupType: "Household" }],
    people: [person("marco", "Marco Bakker"), person("lotte", "Lotte Bakker")],
  };
}

test("the Feed says when the people at home sit down to breakfast and dinner in the kitchen", () => {
  const project = street(), meals = householdMeals(project).get("home");
  assert.ok(meals);
  const feed = createMealFeed(), home = [{ id: "marco", place: "home" }, { id: "lotte", place: "home/kitchen" }];
  assert.deepEqual(feed(project, home, meals.breakfast.start - 2, 0, undefined), [], "nothing before the meal");
  const breakfast = feed(project, home, meals.breakfast.start + 1, 3, "07:00").map((line) => line.text);
  assert.deepEqual(breakfast, ["Marco Bakker and Lotte Bakker have breakfast together in the kitchen at home (Bakker household)."]);
  assert.deepEqual(feed(project, home, meals.breakfast.start + 5, 4, undefined), [], "once per meal");
  const out = [{ id: "marco", place: "office" }, { id: "lotte", place: "home" }];
  const dinner = feed(project, out, meals.dinner.start, 9, "18:00").map((line) => line.text);
  assert.deepEqual(dinner, ["Lotte Bakker has dinner in the kitchen at home (Bakker household)."], "only who is home sits down");
});

test("a session that opens or jumps into a meal still tells it", () => {
  const project = street(), meals = householdMeals(project).get("home");
  assert.ok(meals);
  const feed = createMealFeed(), home = [{ id: "marco", place: "home" }, { id: "lotte", place: "home" }];
  assert.equal(feed(project, home, meals.breakfast.start + 15, 400, "07:15").length, 1, "the first frame lands in breakfast");
  assert.deepEqual(feed(project, home, meals.breakfast.end + 600, 900, "17:00"), [], "after it, nothing");
});
