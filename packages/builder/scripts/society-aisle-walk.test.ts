import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import { shopFixture } from "./society-shop-fixture.ts";
import { walkingSecondsLeft } from "./society-home-rooms.ts";

const milk = "La Serenísima whole milk";
function timed() {
  const fixture = shopFixture();
  const { world, view, clock } = fixture;
  view.simSecondsPerTick = 1;
  function observe(tick: number) {
    view.tick = tick;
    clock.simTimeSec = 520 * 60 + tick * (view.simSecondsPerTick ?? 1);
    world.clock(tick);
    world.settle(new Map([...world.state].map(([id, s]) => [id, s.place])));
  }
  observe(0);
  return { ...fixture, call: fixture.begin, observe };
}

it("the milk is six metres away and cannot be taken one second after leaving produce", async () => {
  const { observe, world, call, wakes } = timed();
  const move = (to: string) => call("lucia", "go", { to });
  await move("produce");
  observe(12);
  expect(world.of("lucia").spot).toBe("produce");
  const started = wakes.length;
  const reply = await move("dairy cold case");
  expect(reply).not.toContain(milk);
  expect(reply).toContain("5s");
  observe(13);
  expect(walkingSecondsLeft(world, "lucia")).toBe(4);
  expect(world.targets("lucia").unavailable).toContain("take");
  expect(world.wakeInput("lucia", { reach: [], posts: [], messages: 0 }).things.join()).not.toContain(milk);
  expect(wakes.slice(started)).not.toContain("lucia:browsing");
  expect(await call("lucia", "take", { item: milk })).toContain("still walking");
  expect(world.record.at(-1)).toMatchObject({ kind: "verb", verb: "take", ok: false });
  expect(await move("checkout")).toContain("still walking");
  expect(await call("lucia", "say", { text: "Just a second!" })).toContain("Said aloud");
  expect(world.record.some(e => e.kind === "pick")).toBe(false);
  observe(16);
  expect(world.earshot("lucia").xy?.[0]).toBeCloseTo(4.8);
  expect(world.of("lucia").spot).not.toBe("dairy cold case");
  observe(17);
  observe(17);
  expect(wakes.slice(started).filter(s => s === "lucia:browsing")).toHaveLength(1);
  expect(world.earshot("lucia").xy).toEqual([6, 0]);
  expect(world.targets("lucia").fields["take.item"]).toContain(milk);
  expect(await call("lucia", "take", { item: milk })).toContain("in your basket");
  const trace = buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1 });
  expect(auditBehavior(trace).checkout.aisleReach.rows).toMatchObject([
    { tracked: true, metres: 6, elapsedSec: 5, status: "elapsed" },
  ]);
});

it("coarse observations allow arrival on the first frame after the walk and never announce it early", async () => {
  const { world, observe, call, wakes, view } = timed();
  view.simSecondsPerTick = 5;
  await call("nico", "go", { to: "dairy cold case" });
  await call("lucia", "go", { to: "dairy cold case" });
  expect(world.nextTo("lucia", "nico")).toBe(false);
  observe(1);
  expect(world.nextTo("lucia", "nico")).toBe(false);
  expect(wakes.some(w => w.endsWith(":entered aisle"))).toBe(false);
  observe(2);
  expect(world.nextTo("lucia", "nico")).toBe(true);
  expect(wakes.filter(w => w === "nico:entered aisle")).toHaveLength(1);
});

it("does not reveal shelves after interruption, and samples stock when the walker arrives", async () => {
  for (const why of ["sleep", "leave", "rewind"]) {
    const { world, observe, call, where, inspected } = timed();
    observe(10);
    await call("lucia", "go", { to: "aisle 2" });
    if (why === "sleep") where.lucia = { place: "dia-market", moving: false, sleeping: true };
    if (why === "leave") where.lucia = { place: "home-vega", moving: false };
    if (why === "rewind") observe(1);
    observe(30);
    expect(inspected).toEqual([]);
    expect(walkingSecondsLeft(world, "lucia")).toBe(0);
    expect(world.of("lucia").spot).not.toBe("aisle 2");
    expect(world.of("lucia").notes.join()).not.toContain("Pureza");
  }
  const { world, observe, call, clock } = timed();
  clock.minute = 509;
  await call("lucia", "go", { to: "bakery" });
  clock.minute = 510;
  observe(8);
  expect(world.targets("lucia").fields["take.item"]).toContain("fresh bread");
});
