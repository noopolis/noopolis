import { afterEach, expect, it } from "vitest";
import { clearMindDishes, dishesAt, noteDishLeft, noteDishesCleared } from "./mind-dishes.ts";

afterEach(clearMindDishes);

it("keeps a used dish where it was left until somebody takes it to the sink and washes it", () => {
  noteDishLeft("home", "living room", "ana", "plate");
  noteDishLeft("home", "living room", "ana", "cup");
  noteDishLeft("home", "kitchen", "ben", "cup");
  noteDishesCleared("home", "living room", ["ana"], false);
  expect(dishesAt("home")).toEqual([
    { what: "cup", of: "ana", room: "living room" }, { what: "cup", of: "ben", room: "kitchen" },
    { what: "plate", of: "ana", room: "kitchen", sink: true }]);
  noteDishesCleared("home", "kitchen", ["ana", "ben"], true);
  expect(dishesAt("home")).toEqual([{ what: "cup", of: "ana", room: "living room" }]);
});

it("keeps homes apart and lets a dish that nobody left alone", () => {
  noteDishLeft("home", "kitchen", "ana", "plate");
  noteDishesCleared("other", "kitchen", ["ana"], true);
  noteDishesCleared("home", "kitchen", ["ben"], true);
  expect(dishesAt("home")).toHaveLength(1);
  expect(dishesAt("other")).toEqual([]);
});
