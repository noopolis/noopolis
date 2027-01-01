import type { AttachedBundle } from "@noopolis/model";
import { expect, it } from "vitest";
import { handoffTools } from "./society-handoff.ts";
import { shopFixture } from "./society-shop-fixture.ts";
import { createTasks } from "./society-tasks.ts";
import { useThing } from "./society-use.ts";
import { customers, jobs, stockroom } from "./society-work-stock.ts";
import { createWorld, worldPlace } from "./society-world.ts";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";

it("a shelf gap is work at that shelf only, and filling it moves real packs", async () => {
  const m = shopFixture(), { world, autonomy: { tasks } } = m;
  const shelf = () => world.shopFloor(world.placeOf("nico"))?.sections.flatMap(s => s.items).find(i => i.id === "milk-dia");
  const use = (id: string, action: string) => useThing(world, id, "shelf", action, () => {}, { onHomeAction: task => { tasks.start({ ...task, startedSec: world.seconds() }); } });
  expect(world.of("nico").spot).toBe("checkout");
  expect(jobs(world, "nico")).toEqual([]);
  expect(stockroom(world, "nico")).toContainEqual({ section: "dairy cold case", item: "Día house milk", count: 6 });
  await m.call("nico", "go", { to: "dairy" });
  const job = { thing: "shelf", action: "restock Día house milk", item: "Día house milk", have: 6, room: 12, supply: 6, seconds: 64 };
  expect(jobs(world, "nico")).toEqual([job]);
  expect(world.targets("nico").dependent?.["use.action"]?.options.shelf).toContain(job.action);

  await m.call("lucia", "go", { to: "dairy" });
  expect(jobs(world, "lucia")).toEqual([]);
  expect(stockroom(world, "lucia")).toEqual([]);
  expect(use("lucia", job.action)).not.toContain("You start");
  await m.call("lucia", "take", { item: "Día house milk" });
  expect(customers(world, "nico")).toEqual([{ who: "lucia", at: "dairy cold case", basket: 1 }]);

  expect(use("nico", job.action)).toBe("You start to restock Día house milk (64s).");
  m.elapse(63);
  tasks.advance(world.seconds());
  expect(shelf()).toMatchObject({ stock: 5, back: 6 });
  m.elapse(1);
  tasks.advance(world.seconds());
  expect(shelf()).toMatchObject({ stock: 11, back: 0, room: 12 });
  expect(jobs(world, "nico")).toEqual([]);
  expect(world.record.findLast(e => e.kind === "work-done")).toMatchObject({ agent: "nico", item: "Día house milk", added: 6, have: 11 });
});

it("leaving the shelf stops the work and moves nothing", async () => {
  const m = shopFixture(), { world, autonomy: { tasks } } = m;
  await m.call("nico", "go", { to: "produce" });
  useThing(world, "nico", "shelf", "restock bag of potatoes", () => {}, { onHomeAction: task => { tasks.start({ ...task, startedSec: world.seconds() }); } });
  await m.call("nico", "go", { to: "bakery" });
  m.elapse(600);
  tasks.advance(world.seconds());
  expect(world.record.some(e => e.kind === "work-done")).toBe(false);
  // The morning bread is on its rack already: 8 of 8.
  expect(jobs(world, "nico").map(j => j.item)).toEqual(["water crackers"]);
});

const desk: AttachedBundle = { bundle: "work-stock", params: { at: "triage desk", stock: ["surgical mask 5", "paracetamol 9"],
  jobs: ["pack a house call kit: surgical mask 2, paracetamol 1 = house call kit 1, room for 3, 2m", "not a job"] } };
function post() {
  const place = worldPlace({ id: "post", kind: "work", name: "Post", members: ["ana"], bundles: [{ bundle: "room-with-rules" }, desk] });
  const agents = ["ana", "ben"].map((id): AgentMindSpec => ({ id, name: id, home: "post", body: "llm", rules: "deterministic", voice: false }));
  const view: WorldView = { places: [place], minute: 540, time: "09:00", tick: 0, simTimeSec: 0, simSecondsPerTick: 1, where: () => ({ place: "post", moving: false }) };
  const world = createWorld({ seed: "post", agents, places: [place], view, wake() {} });
  world.settle(new Map());
  world.of("ben").spot = "triage desk";
  const tasks = createTasks(world);
  const time = (sec: number) => { view.tick = view.simTimeSec = sec; tasks.advance(sec); };
  const pack = (id = "ana") => useThing(world, id, "triage desk", "pack a house call kit", () => {}, { onHomeAction: task => { tasks.start({ ...task, startedSec: world.seconds() }); } });
  const lying = () => Object.fromEntries(world.left.map(e => [e.item.label, e.item.count]));
  return { world, time, pack, lying };
}

it("supplies become kits until the supplies run out, and both can be taken by the piece", () => {
  const { world, time, pack, lying } = post();
  expect(world.of("ana").spot).toBe("triage desk");
  expect(jobs(world, "ben")).toEqual([]);
  expect(jobs(world, "ana")).toEqual([{ thing: "triage desk", action: "pack a house call kit", item: "house call kit", have: 0, room: 3, supply: 2, seconds: 120 }]);
  expect(pack()).toBe("You start to pack a house call kit (120s).");
  expect(pack()).toBe("You are already doing that.");
  time(120);
  expect(lying()).toEqual({ "surgical mask": 3, paracetamol: 8, "house call kit": 1 });
  pack();
  time(240);
  expect(lying()).toEqual({ "surgical mask": 1, paracetamol: 7, "house call kit": 2 });
  expect(jobs(world, "ana")).toEqual([]);
  expect(pack()).toBe("There is no triage desk here.");
  const take = handoffTools({ world, acted() {}, wake() {} }, "ana", (p, key) => String((p as Record<string, unknown>)[key] ?? "")).take;
  expect(take({ item: "house call kit" })).toContain("You take");
  expect(take({ item: "9 paracetamol" })).toBe("There are only 7.");
  expect(lying()).toEqual({ "surgical mask": 1, paracetamol: 7, "house call kit": 1 });
  expect(world.of("ana").items).toMatchObject([{ label: "house call kit", count: 1 }]);
});
