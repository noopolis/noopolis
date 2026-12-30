import { auditBehavior, buildBehaviorTrace, itemText } from "@noopolis/model";
import { expect, it } from "vitest";
import { shopFixture } from "./society-shop-fixture.ts";
import { createTasks } from "./society-tasks.ts";

const milk = "La Serenísima whole milk";
const labeled = milk + " (for Rosa Paz)";
const extra = { reach: [], posts: [], messages: 0 };

async function purchase(person = "Rosa Paz") {
  const f = shopFixture(["Behind the till: reserved La Serenisima whole milk for Lucia Vega (for " + person + ")."]);
  const { world, call } = f;
  await call("lucia", "go", { to: "dairy" });
  expect(await call("lucia", "take", { item: milk })).toContain("basket");
  await call("lucia", "go", { to: "checkout" });
  expect(await call("lucia", "take", { item: "reserved milk" })).toContain("basket");
  expect(world.wakeInput("lucia", extra).holding.join()).toContain("for " + person);
  expect(await call("lucia", "use", { thing: "checkout till", action: "pay basket by debit card" })).toContain("Paid $124");
  const home = () => {
    f.where["lucia"] = { place: "home-vega", moving: false };
    f.where["rosa"] = { place: "home-vega", moving: false };
    world.settle(new Map([["lucia", "dia-market"]]));
    world.of("lucia").spot = "kitchen";
    world.of("rosa").spot = "kitchen";
  };
  const audit = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 600 }));
  return { ...f, home, audit };
}

it("keeps the recipient label from the till through a door pickup without combining the other carton", async () => {
  const { world, call, home, audit } = await purchase();
  expect(world.of("lucia").items.filter(i => i.kind === "goods").map(itemText)).toEqual([milk, labeled]);
  expect(world.targets("lucia").fields["hand.item"]).toEqual(expect.arrayContaining([milk, labeled]));
  expect(audit().checkout.errors).toEqual([]);
  expect(audit().review.shoppingRequests[0]).toMatchObject({ who: "rosa", outcome: "no-recorded-receipt" });
  home();
  for (const id of ["lucia", "rosa"]) world.of(id).spot = "living room";
  expect(await call("lucia", "hand", { item: labeled, to: "door" })).toContain("doorway");
  expect(world.of("lucia").items.filter(i => i.kind === "goods").map(itemText)).toEqual([milk]);
  expect(audit().review.shoppingRequests[0]?.outcome).toBe("deposited");
  expect(world.targets("rosa").fields["take.item"]).toContain(labeled);
  expect(await call("rosa", "take", { item: "milk" })).toContain("You take");
  expect(world.of("rosa").items.map(itemText)).toContain(labeled);
  expect(world.propContext("rosa")).toMatchObject({ hasOwn: true, marked: false });
  expect(audit().transfers.inconsistent).toEqual([]);
  expect(audit().review.shoppingRequests[0]?.outcome).toBe("received");
  expect(audit().itemHistory.map(h => h.last).sort()).toEqual(["purchased", "received"]);
});

it("does not count someone else's pickup as a delivery", async () => {
  const { world, call, home, where, audit } = await purchase();
  home();
  where["nico"] = { place: "home-vega", moving: false };
  world.of("nico").spot = "kitchen";
  expect(await call("lucia", "hand", { item: labeled, to: "@nico" })).toContain("hold out");
  expect(await call("nico", "take", { item: "milk" })).toContain("You take");
  expect(audit().review.shoppingRequests[0]?.receipt).toBeNull();
  expect(audit().transfers.inconsistent).toEqual([]);
  expect(audit().itemHistory.find(b => b.note)?.steps.at(-1)?.agent).toBe("nico");
  expect(world.of("nico").items.map(itemText)).toContain(labeled);
  expect(await call("nico", "hand", { item: "milk", to: "@rosa" })).toContain("hold out");
  expect(await call("rosa", "take", { item: "milk" })).toContain("You take");
  expect(audit().review.shoppingRequests[0]?.outcome).toBe("received");
});

it("stops ordinary unpacking if only the delivery remains, but allows a deliberate override", async () => {
  const { world, call, home } = await purchase();
  home();
  const tasks = createTasks(world);
  tasks.start({ agent: "lucia", place: "home-vega", room: "kitchen", prop: "table", action: "unpack groceries",
    startedSec: 0, durationSec: 45, taskId: "pack" });
  expect(await call("lucia", "hand", { item: milk, to: "table" })).toContain("on the table");
  tasks.advance(46);
  expect(world.record.find(e => e.kind === "task_end")).toMatchObject({ status: "interrupted" });
  expect(world.of("lucia").items.filter(i => i.kind === "goods").map(itemText)).toEqual([labeled]);
  const actions = world.targets("lucia").dependent?.["use.action"]?.options["table"];
  expect(actions).toContain("unpack all groceries");
  expect(actions).not.toContain("unpack groceries");
  expect(await call("lucia", "use", { thing: "table", action: "unpack groceries" })).toContain("marked for someone else");
  expect(await call("lucia", "use", { thing: "table", action: "unpack all groceries" })).toContain("You unpack");
});

it("does not invent the identity behind an unnamed beneficiary", async () => {
  const { world, audit } = await purchase("a neighbor");
  expect(world.of("lucia").items.filter(i => i.kind === "goods")).toMatchObject([{ label: milk, count: 2 }]);
  expect(audit().review.shoppingRequests[0]).toMatchObject({ who: null, outcome: "unknown-beneficiary" });
});

it("returns the chosen carton at the original section or checkout and charges only for the remaining one", async () => {
  for (const giveBack of ["reserved milk", milk]) {
    const { call, world } = shopFixture(["Behind the till: reserved La Serenisima whole milk for Lucia Vega (for Rosa Paz)."]);
    await call("lucia", "go", { to: "dairy" });
    expect(await call("lucia", "take", { item: milk })).toContain("basket");
    await call("lucia", "go", { to: "produce" });
    expect(await call("lucia", "hand", { item: milk, to: "shelf" })).toContain("Return that at checkout or dairy");
    expect(world.targets("lucia").fields["hand.to"]).not.toContain("shelf");
    await call("lucia", "go", { to: "checkout" });
    expect(await call("lucia", "take", { item: "reserved milk" })).toContain("basket");
    expect(world.targets("lucia").fields["hand.to"]).toContain("shelf");
    expect(world.targets("lucia").fields["hand.item"]).toEqual(expect.arrayContaining([milk, "reserved " + milk]));
    const reserved = giveBack !== milk;
    expect(await call("lucia", "hand", { item: giveBack, to: "shelf" })).toContain(reserved ? "behind the till" : "on the shelf");
    expect(await call("lucia", "use", { thing: "checkout till", action: "pay basket by debit card" })).toContain("Paid $62");
    expect(world.of("lucia").items.filter(i => i.kind === "goods").map(itemText)).toEqual([reserved ? milk : labeled]);
    const evidence = auditBehavior(buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 600 }));
    expect(evidence.checkout.errors).toEqual([]);
    expect(evidence.review.shoppingRequests).toHaveLength(reserved ? 0 : 1);
  }
});

it("detects a recipient changed after collection, including when the price and product never change", async () => {
  const { world, audit } = await purchase();
  const bank = world.record.find(e => e.kind === "bank");
  if (!bank || !Array.isArray(bank.goods)) throw Error("Missing itemized checkout");
  const goods = bank.goods as { forAgent?: string; note?: string }[];
  const marked = goods.find(g => g.forAgent);
  if (!marked) throw Error("Missing marked carton");
  expect(audit().checkout.errors).toEqual([]);
  marked.forAgent = "nico";
  expect(audit().checkout.errors).toHaveLength(1);
  marked.forAgent = "rosa";
  marked.note = "for Another Person";
  expect(audit().checkout.errors).toHaveLength(1);
});

it("detects an invented delivery label on both halves of a transfer", async () => {
  const { world, call, home, audit } = await purchase();
  home();
  await call("lucia", "hand", { item: labeled, to: "@rosa" });
  await call("rosa", "take", { item: "milk" });
  expect(audit().transfers.inconsistent).toEqual([]);
  for (const e of world.record.filter(e => e.kind === "hand" || e.kind === "take")) e.forAgent = "nico";
  expect(audit().transfers.inconsistent.length).toBeGreaterThan(0);
  expect(audit().review.shoppingRequests[0]?.receipt).toBeNull();
});
