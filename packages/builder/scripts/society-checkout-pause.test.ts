import { expect, it } from "vitest";
import { shopFixture } from "./society-shop-fixture.ts";

// Allow for the two walks and up to 28 seconds of browsing after arrival.
const start = 50;
const place = "dia-market";
async function counter(paid = true) {
  const f = shopFixture();
  const { world, call, view, clock, where, autonomy } = f;
  const tick = (at: number) => {
    clock.simTimeSec = 520 * 60 + at;
    clock.minute = Math.floor(clock.simTimeSec / 60);
    view.tick = at;
    world.clock(at);
  };
  const ready = (at: number) => {
    tick(at);
    return autonomy.selectWakes(at, new Set()).some(a => a.id === "lucia");
  };
  const spend = async () => {
    await call("lucia", "go", { to: "dairy" });
    expect(await call("lucia", "take", { item: "La Serenísima whole milk" })).toContain("basket");
    await call("lucia", "go", { to: "checkout" });
    expect(await call("lucia", "use", { thing: "checkout till", action: "pay basket by debit card" })).toContain("Paid $62");
  };
  tick(0);
  if (paid) {
    await spend();
    expect(ready(start)).toBe(true);
    expect(autonomy.wakeTiming("lucia", start)?.source).toBe("signal");
  } else {
    tick(start);
    world.of("lucia").spot = "checkout";
  }
  where.rosa = { place, moving: false };
  world.of("rosa").spot = "checkout";
  const pause = async (at: number, goal?: string, before?: () => void) => {
    const first = world.record.length;
    await call("lucia", "wait", goal ? { for: goal } : {});
    before?.();
    autonomy.recordTurn("lucia", at, world.record.slice(first).filter(e => e.agent === "lucia"), goal);
  };
  return { ...f, ready, pause, spend };
}

it("gives a paid shopper one further decision at a shared till without acting or displacing another shopper", async () => {
  const { ready, pause, autonomy, where, world } = await counter();
  const prior = world.record.length;
  await pause(start);
  let at = start + 1;
  while (at <= start + 25 && !ready(at)) at++;
  expect(at - start).toBeGreaterThanOrEqual(10);
  expect(at - start).toBeLessThanOrEqual(20);
  expect(autonomy.wakeTiming("lucia", at)).toEqual({ source: "checkout", delaySec: at - start, lateSec: 0 });
  expect(world.record.slice(prior).filter(e => e.agent === "lucia").map(e => e.kind)).toEqual(["wait", "verb"]);
  await pause(at);
  expect(ready(at + 45)).toBe(false);
  // Other people may get the room first, especially on a skipped tick.
  let next = at + 46;
  while (next <= at + 270 && !ready(next)) next++;
  expect(next - at).toBeGreaterThanOrEqual(220);
  expect(next - at).toBeLessThanOrEqual(262);
  expect(autonomy.wakeTiming("lucia", next)?.source).toBe("routine");
  for (const person of ["lucia", "rosa"]) {
    expect(where[person]?.place).toBe(place);
    expect(world.of(person).spot).toBe("checkout");
  }
});

it("leaves explicit waits, solitary shoppers, prior visits, workers, other aisles and active tasks alone", async () => {
  for (const kind of ["timed", "goal", "alone", "outside", "earlier", "unpaid", "staff", "task", "clock", "moving", "sleeping", "session"]) {
    const { ready, pause, world, where, autonomy } = await counter(kind !== "unpaid");
    const here = world.placeOf("lucia");
    if (!here) throw Error("shop expected");
    if (kind === "alone") world.of("rosa").spot = "dairy";
    if (kind === "outside") world.of("lucia").spot = "outside";
    if (kind === "earlier") world.log("arrive", { agent: "lucia", place });
    if (kind === "staff") here.setup.staff.push("lucia");
    if (kind === "task") autonomy.startTask("lucia", "read", 120, start);
    if (kind === "sleeping") where.rosa = { place, moving: false, sleeping: true };
    if (kind === "session") world.log("session", {});
    await pause(start, kind === "goal" ? "for the bread" : kind === "timed" ? "90 seconds" : undefined, () => {
      if (kind === "clock") world.of("lucia").clockWait = { signaled: false, time: "08:50", minute: 530 };
      if (kind === "moving") world.log("go", { agent: "lucia", place: "home-vega" });
    });
    expect(ready(start + 25), kind).toBe(false);
  }
});

it("respects an earlier interruption and never reuses that payment when the shopper waits again", async () => {
  const { ready, pause, autonomy } = await counter();
  await pause(start);
  autonomy.wake("lucia", "called?", start);
  expect(ready(start + 8)).toBe(true);
  expect(autonomy.wakeTiming("lucia", start + 8)?.source).toBe("signal");
  await pause(start + 8);
  expect(ready(start + 50)).toBe(false);
});

it("can reconsider once after a second payment, and records competition for the same room", async () => {
  const { ready, pause, spend, autonomy, clock, world } = await counter();
  await pause(start);
  clock.simTimeSec = 520 * 60 + start + 23;
  world.clock(start + 23);
  expect(autonomy.selectWakes(start + 23, new Set(["rosa"])).some(a => a.id === "lucia")).toBe(false);
  let free = start + 24;
  while (free <= start + 26 && !ready(free)) free++;
  const timing = autonomy.wakeTiming("lucia", free);
  if (timing?.source !== "checkout") throw Error("Expected checkout reminder");
  expect(timing.delaySec + timing.lateSec).toBe(free - start);
  expect(timing.lateSec).toBeGreaterThan(0);
  await spend();
  let first = clock.simTimeSec - 520 * 60 + 1;
  while (first < free + 50 && !ready(first)) first++;
  expect(autonomy.wakeTiming("lucia", first)?.source).toBe("signal");
  await pause(first);
  let next = first + 1;
  while (next < first + 25 && !ready(next)) next++;
  expect(autonomy.wakeTiming("lucia", next)?.source).toBe("checkout");
});
