import { expect, it } from "vitest";
import { dishSignal } from "./society-dish-signal.ts";

it("shows a used plate or cup from the record of who left, moved or washed it", () => {
  expect(dishSignal("dish-left", { agent: "ana", place: "home", room: "kitchen", item: "cup", standing: 2 })).toEqual({ kind: "dish", did: "left", place: "home", room: "kitchen", of: ["ana"], item: "cup" });
  expect(dishSignal("dish-moved", { agent: "ben", place: "home", room: "living room", count: 2, of: ["ana", "ben"] })).toEqual({ kind: "dish", did: "moved", place: "home", room: "living room", of: ["ana", "ben"] });
  expect(dishSignal("dish-clean", { agent: "ben", place: "home", room: "kitchen", of: ["ana"] })?.did).toBe("clean");
});

it("shows nothing for another record", () => {
  expect(dishSignal("used", { agent: "ana", place: "home", room: "kitchen", action: "eat" })).toBeUndefined();
  expect(dishSignal("toString", { agent: "ana", place: "home", room: "kitchen" })).toBeUndefined();
});
