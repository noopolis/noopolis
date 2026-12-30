import { wakeParts } from "@noopolis/model";
import { groundedSituation } from "./society-turn-evidence.ts";
import { expect, it } from "vitest";
import { physicalContext } from "./society-continuity.ts";
import { shopFixture } from "./society-shop-fixture.ts";
import { walkingSecondsLeft } from "./society-home-rooms.ts";

async function arriving() {
  const scene = shopFixture();
  const { world, where, clock, call, autonomy } = scene;
  for (const id of ["lucia", "rosa"]) where[id] = { moving: false, place: "home-vega" };
  world.settle(new Map());
  world.of("lucia").spot = "living room";
  world.of("rosa").spot = "kitchen";
  const began = clock.simTimeSec;
  const at = (seconds: number) => { clock.simTimeSec = began + seconds; };
  const selected = (second: number, busy: string[] = []) => {
    at(second);
    return autonomy.selectWakes(second, new Set(busy)).some(a => a.id === "lucia");
  };
  await call("lucia", "go", { to: "kitchen" });
  expect(walkingSecondsLeft(world, "lucia")).toBe(10);
  return { ...scene, at, selected };
}

it("hears a complete question on the way in and retains the ordinary arrival decision after replying", async () => {
  const { at, selected, autonomy, call, world, view, agents } = await arriving();
  at(1);
  await call("rosa", "say", { to: "Lucía", text: "Coffee?" });
  expect(selected(1)).toBe(false);
  expect(selected(5, ["rosa"])).toBe(false);
  expect(selected(6)).toBe(true);
  expect(world.of("lucia").heard.at(-1)).toMatchObject({ text: "Coffee?", called: true });
  expect(physicalContext(world, "lucia", view)).toContain("Walking into the kitchen. About 4s");
  const actor = agents.find(p => p.id === "lucia");
  if (!actor) throw Error("Missing test walker");
  const describe = () => groundedSituation(wakeParts(world.wakeInput("lucia", { posts: [], messages: 0, reach: [] })), world, actor, view);
  expect(describe()).toContain("Visible ahead:");
  expect(describe()).not.toContain("Available here:");
  const start = world.record.length;
  expect(await call("lucia", "say", { to: "Rosa", text: "Yes." })).toContain("Said aloud");
  autonomy.recordTurn("lucia", 6, world.record.slice(start).filter(e => e.agent === "lucia"));
  expect(selected(7)).toBe(false);
  expect(selected(10)).toBe(false);
  expect(physicalContext(world, "lucia", view)).toContain("Here: kitchen.");
  expect(selected(23)).toBe(true);
  expect(selected(24)).toBe(false);
});

it("keeps movement and handling constrained until arrival, even in one batch, with no silent successful effects", async () => {
  const { call, world, at } = await arriving();
  world.addItem("lucia", { id: "bag", label: "flour", kind: "goods", count: 1 });
  for (const sec of [0, 9]) {
    at(sec);
    const start = world.record.length;
    for (const [verb, params] of [
      ["go", { to: "bathroom" }], ["go", { to: "dia-market" }], ["leave", {}],
      ["hand", { item: "flour", to: "Rosa" }], ["use", { thing: "kettle", action: "make coffee" }], ["take", { item: "cup" }],
    ] as const) expect(await call("lucia", verb, params)).toContain("still walking");
    expect(world.record.slice(start).every(e => e.kind === "verb" && e.ok === false)).toBe(true);
    expect(world.offers).toHaveLength(0);
    expect(world.roomOf("lucia")).toBe("kitchen");
  }
  at(10);
  expect(await call("lucia", "hand", { item: "flour", to: "Rosa" })).toContain("hold out");
  expect(await call("rosa", "take", { item: "flour" })).toContain("flour");
});

it("does not wake an idle walker early and discards obsolete walking time on a clock reset", async () => {
  const { selected, autonomy, world } = await arriving();
  autonomy.wake("lucia", "blocked action");
  expect(selected(9)).toBe(false);
  expect(selected(10)).toBe(true);
  selected(-2);
  expect(world.roomWalks.has("lucia")).toBe(false);
  expect(walkingSecondsLeft(world, "lucia")).toBe(0);
});

it("a pause on approach preserves the arrival check, a specific wait replaces it", async () => {
  for (const goal of ["", "09:30"]) {
    const { at, selected, autonomy, call, world } = await arriving();
    at(1);
    await call("rosa", "say", { to: "Lucía", text: "Coffee?" });
    expect(selected(6)).toBe(true);
    const start = world.record.length;
    await call("lucia", "wait", goal ? { for: goal } : {});
    autonomy.recordTurn("lucia", 6, world.record.slice(start), world.of("lucia").waitingFor);
    expect(selected(23)).toBe(!goal);
    expect(selected(24)).toBe(false);
  }
});

it("keeps the kitchen decision when leaving a running task, and leaves a refused movement alone", async () => {
  const { world, where, clock, call, autonomy } = shopFixture();
  where["lucia"] = { moving: false, place: "home-vega" };
  world.settle(new Map());
  world.of("lucia").spot = "living room";
  const since = clock.simTimeSec;
  autonomy.startTask("lucia", "read", 600, 0, { place: "home-vega", room: "living room", prop: "book", taskId: "chapter" });
  autonomy.noteOutcome("lucia", 0, false, true);
  expect(await call("lucia", "go", { to: "living room" })).toContain("already");
  expect(autonomy.tasks.current("lucia")?.taskId).toBe("chapter");
  clock.simTimeSec += 50;
  const before = world.record.length;
  await call("lucia", "go", { to: "kitchen" });
  autonomy.recordTurn("lucia", 50, world.record.slice(before).filter(e => e.agent === "lucia"));
  expect(autonomy.tasks.current("lucia")).toBeUndefined();
  expect(world.record.filter(e => e.kind === "task_end")).toMatchObject([{ status: "interrupted" }]);
  const selected = (after: number) => {
    clock.simTimeSec = since + 50 + after;
    return autonomy.selectWakes(50 + after, new Set()).some(a => a.id === "lucia");
  };
  expect(selected(9)).toBe(false);
  expect(selected(23)).toBe(true);
  expect(autonomy.wakeTiming("lucia", 73)?.source).toBe("signal");
  expect(selected(24)).toBe(false);
});
