import type { Item } from "@noopolis/model";
import { expect, it } from "vitest";
import { handsNeeded } from "./society-carrying.ts";
import { shopFixture } from "./society-shop-fixture.ts";

const tool = (label: string, id = label): Item => ({ id, label, kind: "tool", count: 1 });
const goods = (label: string, count = 1): Item => ({ id: label, label, kind: "goods", count });

it("counts hands, pockets, bags and boxes", () => {
  const needs = (...items: Item[]) => handsNeeded(items);
  expect(needs(tool("phone"), tool("front door key"), { id: "c", label: "cash", kind: "money", count: 600 })).toBe(0);
  expect(needs(tool("laptop"))).toBe(1);
  expect(needs(goods("fresh bread", 3))).toBe(3);
  expect(needs(tool("cloth shopping tote"))).toBe(0);
  expect(needs(tool("cloth shopping tote"), goods("fresh bread", 3))).toBe(1);
  expect(needs(tool("cloth shopping tote"), goods("fresh bread", 12))).toBe(3);
  expect(needs(tool("large cardboard box"))).toBe(2);
  expect(needs(tool("large cardboard box"), tool("laptop"), goods("fresh bread", 3))).toBe(2);
  // A bag of flour is groceries. It carries nothing else.
  expect(needs(goods("flour bag"), goods("fresh bread", 2))).toBe(3);
  // A hot cup does not go into a bag.
  expect(needs(tool("tote"), { ...goods("cup of mate"), use: "drink" }, goods("fresh bread", 2))).toBe(2);
  // What somebody brought from the start has its place in their pockets or own bag.
  expect(handsNeeded([tool("laptop"), tool("book"), goods("fresh bread")], new Set(["laptop", "book"]))).toBe(1);
});

function table() {
  const f = shopFixture(), { world, where } = f;
  for (const id of ["lucia", "rosa"]) { where[id] = { place: "home-vega", moving: false }; world.of(id).spot = "living room"; }
  const put = (item: Item) => { world.left = [...world.left, { place: "home-vega", spot: "desk", item, transferId: "t-" + item.id }]; };
  const held = (id = "lucia") => world.of(id).items.map(i => i.label).filter(l => l !== "debit card");
  const take = (item: string, id = "lucia") => f.call(id, "take", { item });
  return { ...f, put, held, take };
}

it("refuses a third object, says why, and lets a tote make room", async () => {
  const { world, call, put, held, take } = table();
  for (const label of ["laptop", "atlas", "vase", "cloth tote", "key"]) put(tool(label));
  for (const label of ["laptop", "atlas", "key"]) expect(await take(label)).toContain("You take");
  const before = world.record.filter(e => e.kind === "take").length;
  expect(await take("vase")).toBe("Your hands are full: laptop, atlas. Put something down first, or carry things in a bag or box.");
  expect(held()).toEqual(["laptop", "atlas", "key"]);
  expect(world.record.filter(e => e.kind === "take")).toHaveLength(before);
  expect(world.wakeInput("lucia", { reach: [], messages: 0, posts: [] }).holding).toContain("both hands are full");
  expect(await take("cloth tote")).toContain("You take");
  expect(world.wakeInput("lucia", { reach: [], messages: 0, posts: [] }).holding).not.toContain("both hands are full");
  expect(await take("vase")).toContain("You take");
  // The bag cannot leave while it holds more than two hands can.
  for (const to of ["desk", "@rosa"]) expect(await call("lucia", "hand", { item: "cloth tote", to })).toBe("You carry things in the cloth tote. Put some of them down first.");
  expect(await call("lucia", "hand", { item: "vase", to: "desk" })).toContain("You leave");
  expect(await call("lucia", "hand", { item: "cloth tote", to: "desk" })).toContain("You leave");
});

it("cannot hold a phone out with a large box in both arms", async () => {
  const { world, call } = table();
  for (const label of ["phone", "large cardboard box"]) world.addItem("lucia", tool(label));
  const offer = (item: string) => call("lucia", "hand", { item, to: "@rosa" });
  expect(await offer("phone")).toBe("Your hands are full: large cardboard box. Put something down first, or carry things in a bag or box.");
  expect(world.offers).toEqual([]);
  expect(await offer("large cardboard box")).toContain("You hold out");
});

it("leaves an offer with the giver when the other person has no free hand", async () => {
  const { world, call, held, take } = table();
  world.addItem("lucia", tool("vase"));
  for (const label of ["atlas", "lamp"]) world.addItem("rosa", tool(label));
  await call("lucia", "hand", { item: "vase", to: "@rosa" });
  expect(await take("vase", "rosa")).toContain("Your hands are full: atlas, lamp.");
  expect(held()).toEqual(["vase"]);
  expect(world.offers).toHaveLength(1);
});

it("packs a purchase that two hands cannot hold into one shopping bag", async () => {
  const buy = async (shelf: string, ...labels: string[]) => {
    const f = shopFixture(), act = (verb: string, params: object) => f.call("lucia", verb, params);
    await act("go", { to: shelf });
    for (const item of labels) expect(await act("take", { item })).toContain("basket");
    await act("go", { to: "checkout" });
    const paid = await act("use", { thing: "checkout till", action: "pay basket by debit card" });
    return { paid, items: f.world.of("lucia").items.map(i => i.label), bank: f.world.record.findLast(e => e.kind === "bank") };
  };
  const small = await buy("dairy cold case", "Día house milk", "Ilolay butter");
  expect(small.paid).toContain("Paid $169");
  expect(small.items).not.toContain("shopping bag");
  const large = await buy("dairy cold case", "Día house milk", "Ilolay butter", "natural yogurt");
  expect(large.paid).toContain("It is packed in a shopping bag.");
  expect(large.items.filter(l => l === "shopping bag")).toHaveLength(1);
  expect(large.bank).toMatchObject({ packedIn: "shopping bag" });
});

it("does not pour a cup that nobody can hold", async () => {
  const { world, call } = table();
  world.of("lucia").spot = "kitchen";
  await call("lucia", "use", { thing: "kettle", action: "make mate" });
  for (const label of ["atlas", "vase"]) world.addItem("lucia", tool(label));
  expect(await call("lucia", "use", { thing: "kettle", action: "pour cup" })).toContain("Your hands are full");
  expect(world.of("lucia").items.some(i => i.label === "cup of mate")).toBe(false);
});
