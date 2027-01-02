import { expect, test } from "vitest";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { openPlaces, startOpenWork } from "./society-open-work.ts";
import type { HomeTask } from "./society-task-state.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const person = (id: string): AgentMindSpec => ({ id, name: id, body: "mechanical", rules: "deterministic", home: "flat", voice: false });
function home() {
  const places = [worldPlace({ id: "flat", name: "Home", kind: "home" })], view: WorldView = { places, minute: 560, time: "09:20", tick: 0, where: () => ({ moving: false, place: "flat" }) };
  const w = createWorld({ seed: "open", agents: [person("Alex"), person("Sam")], places, view, wake() {} });
  w.settle(new Map());
  w.of("Alex").spot = "kitchen";
  w.of("Sam").spot = "bedroom";
  const tasks: Omit<HomeTask, "startedSec">[] = [], said: string[] = [];
  const start = (thing: string, action: string, more: { with?: string; open?: true } = { open: true }) =>
    startOpenWork(w, "Alex", thing, action, (_, what) => { said.push(what); return 0 as never; }, { sessionLength: { action, durationSec: 90, elapsedSec: 0, ...more }, onHomeAction: t => tasks.push(t) });
  return { w, tasks, said, start };
}
test("an open act takes one place and a time, and is seen by its own words", () => {
  const { w, tasks, said, start } = home();
  expect(openPlaces(w, "Alex").stations).toContain("table");
  expect(start("table", "polish the brass compass")).toContain("90s");
  expect(tasks).toMatchObject([{ agent: "Alex", prop: "table", action: "polish the brass compass", durationSec: 90, open: true }]);
  expect(said).toEqual(["polish the brass compass at the table"]);
});
test("another room, a person who is not here and a plain use start nothing", () => {
  const { tasks, start } = home();
  expect(start("bed", "polish the brass compass")).toBe("You cannot do that here.");
  expect(start("table", "cheer up Sam", { open: true, with: "Sam" })).toBe("Sam is not here.");
  expect(start("table", "polish the brass compass", {})).toBeUndefined();
  expect(tasks).toEqual([]);
});
