import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "@noopolis/model";
import type { ChatTool } from "./chat-adapter.ts";
import { actionFormat } from "./society-action-format.ts";
import { mind, shopFixture } from "./society-shop-fixture.ts";

const tools = Object.entries(mind.WORLD_VERB_SCHEMAS).map(([name, parameters]): ChatTool => ({
  type: "function", function: { name, description: name, parameters },
}));

function scene(signs?: string[]) {
  const fixture = shopFixture(signs);
  const { world, call } = fixture;
  const packet = (who: string) => actionFormat({ seed: "choices", targets: () => world.targets(who) }, tools, [{ role: "user", content: "Here." }], 0);
  const action = (who: string, name: string, args: object) => packet(who)?.parse(JSON.stringify({ name, arguments: args })).calls[0];
  const choose = async (name: string, args: object, who = "lucia") => {
    const choice = action(who, name, args);
    if (!choice) throw Error("Missing choice for " + name + " " + JSON.stringify(args));
    return call(who, choice.name, choice.arguments);
  };
  return { ...fixture, choose, action, packet };
}

it("lets a constrained shopper pick from the visible shelf and actually pay for the choice", async () => {
  const { world, choose, action } = scene();
  const milk = "Día house milk";
  const choices = () => world.targets("lucia").fields["take.item"];
  expect(choices()).not.toContain(milk);
  await choose("go", { to: "dairy cold case" });
  expect(world.wakeInput("lucia", { reach: [], messages: 0, posts: [] }).things.join(" ")).toContain(milk);
  expect(choices()).toContain(milk);
  expect(choices()).not.toContain("fresh bread");
  expect(action("lucia", "take", { item: "fresh bread" })).toBeUndefined();
  expect(await choose("take", { item: milk })).toContain("$54");
  await choose("go", { to: "checkout" });
  expect(choices()).not.toContain(milk);
  expect(await choose("use", { thing: "checkout till", action: "pay basket by debit card" })).toContain("Paid $54");
  expect(world.of("lucia").items.some(item => item.label === milk)).toBe(true);
});

it("tracks delivery time, empty shelves, rationing, returns and the named shopper's reservation", async () => {
  const { clock, choose, world } = scene(["Behind the till: reserved La Serenisima whole milk for Lucia Vega."]);
  const options = () => world.targets("lucia").fields["take.item"];
  clock.minute = 509;
  await choose("go", { to: "bakery" });
  expect(options()).not.toContain("fresh bread");
  clock.minute = 510;
  expect(options()).toContain("fresh bread");
  await choose("go", { to: "aisle 2" });
  expect(options()).not.toContain("alcohol gel");
  const item = "Pureza 0000 flour";
  await choose("take", { item });
  expect(options()).not.toContain(item);
  await choose("hand", { item, to: "shelf" });
  expect(options()).toContain(item);
  await choose("go", { to: "checkout" });
  const hold = "reserved La Serenísima whole milk";
  expect(options()).toContain(hold);
  expect(world.targets("nico").fields["take.item"]).not.toContain(hold);
  expect(await choose("take", { item: hold })).toContain("You put reserved");
  expect(options()).not.toContain(hold);
});

it("supports every stocked product through the real decision grammar, scoped to one shelf and one package", async () => {
  const { world, clock } = scene();
  const floor = world.shopFloor(world.placeOf("lucia"));
  if (!floor) throw Error("Missing grocery floor");
  let visible = 0, absent = 0;
  for (const section of floor.sections) {
    for (const product of section.items) {
      const { world: w, action, choose } = scene();
      expect(action("lucia", "take", { item: product.label })).toBeUndefined();
      await choose("go", { to: section.name });
      const choice = action("lucia", "take", { item: product.label });
      if (!product.stock || (product.availableFromMinute ?? 0) > clock.minute) {
        expect(choice).toBeUndefined();
        absent++;
        continue;
      }
      const things = w.wakeInput("lucia", { posts: [], reach: [], messages: 0 }).things;
      expect(things.some(s => s.includes(product.label))).toBe(true);
      expect(choice?.name).toBe("take");
      await choose("take", { item: product.label });
      expect(w.shopFloor(w.placeOf("lucia"))?.baskets.get("lucia")).toMatchObject([{ item: { id: product.id }, qty: 1 }]);
      visible++;
    }
  }
  expect({ visible, absent }).toEqual({ visible: 23, absent: 1 });
});

it("can still select a local offer when a shelf is present and loses both out of reach", async () => {
  const { world, where, call, choose } = scene();
  where["rosa"] = { moving: false, place: "dia-market" };
  world.settle(new Map());
  await call("rosa", "go", { to: "produce" });
  await choose("go", { to: "produce" });
  world.addItem("rosa", { label: "paperback", id: "paper", count: 1, kind: "tool" });
  await call("rosa", "hand", { item: "paperback", to: "Lucía" });
  const listed = () => world.targets("lucia").fields["take.item"];
  expect(listed()).toEqual(expect.arrayContaining(["paperback", "red apples"]));
  await choose("go", { to: "aisle 1" });
  expect(listed()).not.toContain("red apples");
  expect(listed()).not.toContain("paperback");
});

it("accepts a real item and beneficiary for staff without offering stock or giving customers the staff command", async () => {
  const { packet, world, action, choose } = scene();
  await choose("go", { to: "checkout" });
  const reservation = { thing: "checkout till", action: "set aside milk for Lucia" };
  const schema = () => JSON.stringify(packet("nico")?.request.response_format);
  expect(schema()).not.toContain("<item>");
  expect(schema()).not.toContain("La Serenísima whole milk");
  expect(action("lucia", "use", reservation)).toBeUndefined();
  expect(await choose("use", reservation, "nico")).toContain("You set aside");
  expect(await choose("use", { ...reservation, action: "release reserved milk to @lucia" }, "nico")).toContain("You offer reserved");
  expect(world.shopFloor(world.placeOf("lucia"))?.baskets.has("lucia")).toBe(false);
  expect(world.record.some(e => e.kind === "pick")).toBe(false);
  const item = "reserved La Serenísima whole milk";
  expect(world.targets("lucia").fields["take.item"]).toContain(item);
  expect(await choose("take", { item })).toContain("You put reserved");
  expect(world.shopFloor(world.placeOf("lucia"))?.baskets.get("lucia")).toMatchObject([{ reserved: true, qty: 1 }]);
  expect(await choose("use", { ...reservation, action: "set aside alcohol gel for Rosa" }, "nico")).toContain("No such stocked item");
  expect(action("nico", "use", { ...reservation, action: "set aside <item> for <name>" })).toBeUndefined();
});

it("ties a reservation addressed by a known handle to the name that can claim it", async () => {
  const { choose, action, world } = scene();
  const hold = (person: string) => ({ thing: "checkout till", action: "set aside milk for " + person });
  expect(action("nico", "use", { ...hold("Lucia"), action: "release reserved milk to @lucia" })).toBeUndefined();
  expect(await choose("use", hold("@nowhere"), "nico")).toContain("Nobody called");
  expect(await choose("use", hold("@lucia"), "nico")).toContain("You set aside");
  await choose("go", { to: "checkout" });
  expect(world.targets("lucia").fields["take.item"]).toContain("reserved La Serenísima whole milk");
});

it("changes payment choices on receipt, keeps an unpaid basket visible and leaves authorization to the till", async () => {
  const { world, choose, action, call } = scene();
  await choose("go", { to: "dairy cold case" });
  await choose("take", { item: "Día house milk" });
  await choose("go", { to: "checkout" });
  const things = () => world.wakeInput("lucia", { reach: [], messages: 0, posts: [] }).things.join(" ");
  const pay = (how: string) => ({ thing: "checkout till", action: "pay basket " + how });
  const debit = pay("by debit card"), cash = pay("in cash"), credit = pay("by credit card");
  const offered = (p: typeof debit) => {
    const visible = things().includes(p.action);
    expect(!!action("lucia", "use", p)).toBe(visible);
    return visible;
  };
  expect(offered(debit)).toBe(true);
  expect(offered(cash)).toBe(false);
  expect(offered(credit)).toBe(false);
  await choose("hand", { item: "debit card", to: "@nico" });
  expect(offered(debit)).toBe(true);
  expect(await choose("take", { item: "debit card" }, "nico")).toContain("You take");
  expect(offered(debit)).toBe(false);
  expect(things()).toContain("$54");
  expect(things()).not.toContain("basket empty");
  expect(await call("lucia", "use", debit)).toContain("need a debit card");
  world.addItem("lucia", { id: "credit", kind: "token", label: "credit card", count: 1 });
  expect(offered(credit)).toBe(true);
  expect(await choose("use", credit)).not.toContain("Paid");
  world.addItem("lucia", { id: "cash", kind: "money", label: "cash", count: 54 });
  expect(offered(cash)).toBe(true);
  expect(await choose("use", cash)).toContain("Paid $54 in cash");
  expect(offered(credit)).toBe(false);
  expect(things()).toContain("basket empty");
});

it("accepts a held credit card with room on the account through the same choice as other tenders", async () => {
  const { world, choose } = scene();
  world.of("lucia").items = [{ id: "credit", kind: "token", label: "credit card", count: 1 }];
  const account = world.accounts.get("lucia")!;
  world.accounts.set("lucia", { ...account, limit: 60 });
  await choose("go", { to: "dairy cold case" });
  await choose("take", { item: "Día house milk" });
  await choose("go", { to: "checkout" });
  expect(await choose("use", { thing: "checkout till", action: "pay basket by credit card" })).toContain("Paid $54 by credit card");
  expect(world.accounts.get("lucia")).toMatchObject({ balance: account.balance, owed: 54 });
  const { checkout } = auditBehavior(buildBehaviorTrace({ worldEvents: world.record, durationSec: 10, simSecondsPerTick: 1 }));
  expect(checkout.errors).toEqual([]);
  expect(checkout.attempts).toMatchObject([{ status: "verified", amount: 54, cash: false, units: 1 }]);
});

it("keeps the clerk's till and other people's reservations at checkout while the clerk browses", async () => {
  const { world, choose, call, action } = scene(["Reserved Pureza 0000 flour for Rosa Paz."]);
  const reserve = { thing: "checkout till", action: "set aside milk for @lucia" };
  const release = { thing: "register", action: "release reserved flour to @lucia" };
  const things = () => world.wakeInput("nico", { reach: [], messages: 0, posts: [] }).things.join(" ");
  expect(things()).toContain("Rosa Paz");
  await choose("go", { to: "dairy cold case" }, "nico");
  expect(things()).toContain("Día house milk $54");
  expect(things()).not.toMatch(/checkout till|Rosa Paz|flour|fresh bread/);
  expect(action("nico", "use", reserve)).toBeUndefined();
  for (const operation of [reserve, release]) expect(await call("nico", "use", operation)).toContain("at checkout");
  const shop = world.shopFloor(world.placeOf("nico"));
  expect(shop?.holds).toMatchObject([{ forName: "Rosa Paz" }]);
  expect(action("nico", "take", { item: "Día house milk" })).toBeUndefined();
  expect(await call("nico", "take", { item: "Día house milk" })).not.toContain("You put");
  expect(shop?.baskets.size).toBe(0);
  await choose("go", { to: "checkout" }, "nico");
  expect(things()).toContain("Rosa Paz");
  expect(await choose("use", reserve, "nico")).toContain("You set aside");
});

it("cannot reserve stock before it arrives or make a clerk collect from their own till", async () => {
  const { clock, choose, world } = scene();
  const shop = world.shopFloor(world.placeOf("nico"));
  const till = (action: string) => choose("use", { thing: "checkout till", action }, "nico");
  clock.minute = 509;
  expect(await till("set aside fresh bread for @lucia")).toContain("No such stocked item");
  expect(shop?.holds).toEqual([]);
  clock.minute++;
  expect(await till("set aside fresh bread for @lucia")).toContain("You set aside");
  expect(await till("set aside milk for @nico")).not.toContain("You set aside");
  expect(await till("release reserved bread to @nico")).not.toContain("You offer");
  expect(shop?.holds).toMatchObject([{ assignedTo: "lucia", forName: "Lucía Vega" }]);
  expect(await till("set aside fresh bread for Lucia")).toContain("Already set aside");
  expect(await till("set aside fresh bread for @rosa")).toContain("You set aside");
  expect(await till("release reserved bread for Rosa to @lucia")).toContain("Already set aside");
  expect(shop?.holds.map(h => h.assignedTo)).toEqual(["lucia", "rosa"]);
});

it("requires a unique name for a new reservation and keeps two people with the same name separate", async () => {
  const { call, world, where } = shopFixture([], "Lucía Vega");
  const till = (action: string) => call("nico", "use", { thing: "checkout till", action });
  expect(await till("set aside milk for Lucia")).toContain("More than one");
  expect(await till("set aside milk for Lucía Vega")).toContain("More than one");
  expect(await till("set aside milk for @lucia2")).toContain("You set aside");
  expect(await till("release reserved milk to Lucia")).toContain("More than one");
  where.rosa = { moving: false, place: "dia-market" };
  world.settle(new Map([...world.state].map(([id, a]) => [id, a.place])));
  for (const id of ["lucia", "rosa"]) await call(id, "go", { to: "checkout" });
  const collect = { thing: "checkout till", action: "collect reserved milk" };
  expect(await call("lucia", "use", collect)).toContain("No matching reservation");
  expect(await call("rosa", "use", collect)).toContain("You put reserved");
  const shop = world.shopFloor(world.placeOf("lucia"));
  expect(shop?.baskets.has("lucia")).toBe(false);
  expect(shop?.baskets.get("rosa")).toHaveLength(1);
});

it("lets a clerk point to a stocked product in the same aisle without giving anyone a basket or speaking for them", async () => {
  const { action, call, choose, world, where, wakes, said } = scene();
  where.rosa = { moving: false, place: "dia-market" };
  world.settle(new Map([...world.state].map(([id, a]) => [id, a.place])));
  await call("rosa", "go", { to: "produce" });
  await choose("go", { to: "dairy cold case" }, "nico");
  const show = { thing: "shelf", action: "point out Día house milk" };
  const canShow = () => !!action("nico", "use", show);
  const things = () => world.wakeInput("nico", { reach: [], messages: 0, posts: [] }).things.join(" ");
  expect(canShow()).toBe(false);
  expect(things()).toContain("Día house milk $54");
  expect(things()).not.toContain("point out");
  await choose("go", { to: "dairy cold case" });
  expect(canShow()).toBe(true);
  expect(things()).toContain("point out");
  expect(action("nico", "use", { ...show, action: "point out red apples" })).toBeUndefined();
  expect(action("lucia", "use", show)).toBeUndefined();
  const shop = world.shopFloor(world.placeOf("nico"));
  const before = structuredClone(shop);
  const accounts = structuredClone(world.accounts);
  const reply = await choose("use", show, "nico");
  expect(reply).toContain("You point out Día house milk");
  expect(world.record.filter(e => e.kind === "used")).toMatchObject([
    { agent: "nico", place: "dia-market", thing: "shelf", section: "dairy", item: "Día house milk", seenBy: ["lucia"] },
  ]);
  expect(world.record.at(-1)).toMatchObject({ kind: "verb", verb: "use", ok: true });
  expect(world.of("lucia").notes.at(-1)).toContain("Nico Costa points out Día house milk");
  expect(wakes).toContain("lucia:shown an item");
  expect(world.of("rosa").notes.join()).not.toContain("Día house milk");
  expect(shop).toEqual(before);
  expect(world.accounts).toEqual(accounts);
  expect(said).toEqual([]);
  expect(await choose("take", { item: "Día house milk" })).toContain("You put");
  expect(shop?.baskets.get("lucia")).toMatchObject([{ qty: 1, item: { price: 54 } }]);
});

it("rechecks the aisle, viewers and current delivery when a shelf gesture actually happens", async () => {
  const { action, call, choose, world, where, clock } = scene();
  for (const id of ["lucia", "nico"]) await choose("go", { to: "bakery" }, id);
  const show = { thing: "shelf", action: "point out fresh bread" };
  clock.minute = 509;
  expect(action("nico", "use", show)).toBeUndefined();
  expect(await call("nico", "use", show)).toContain("not on this shelf");
  clock.minute = 510;
  expect(action("nico", "use", show)?.name).toBe("use");
  where.lucia = { moving: false, place: "dia-market", sleeping: true };
  expect(action("nico", "use", show)).toBeUndefined();
  expect(await call("nico", "use", show)).toContain("Nobody");
  where.lucia = { moving: false, place: "dia-market" };
  await choose("go", { to: "produce" });
  expect(await call("nico", "use", show)).toContain("Nobody");
  for (const id of ["lucia", "nico"]) await choose("go", { to: "aisle 2" }, id);
  expect(await call("nico", "use", show)).toContain("not on this shelf");
  expect(action("nico", "use", { ...show, action: "point out alcohol gel" })).toBeUndefined();
  expect(world.record.some(e => e.thing === "shelf" && e.kind === "used")).toBe(false);
});
