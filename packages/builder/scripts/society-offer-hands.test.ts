import { expect, it } from "vitest";
import { textComposer } from "./society-phone.ts";
import { shopFixture } from "./society-shop-fixture.ts";

function counter() {
  const f = shopFixture(), { world, call } = f;
  world.of("lucia").spot = world.of("nico").spot = "checkout";
  for (const label of ["phone", "drawing book", "pen", "tote"])
    world.addItem("lucia", { id: label, kind: "tool", label, count: 1 });
  const offer = (item: string, to = "@nico") => call("lucia", "hand", { item, to });
  const offered = () => world.offers.filter(o => o.from === "lucia").map(o => o.item.label);
  return { ...f, offer, offered };
}

it("draws an older offer back before extending a third object, without giving it away", async () => {
  const { offer, offered, world, call } = counter();
  const labels = () => world.of("lucia").items.map(i => i.label);
  const before = labels();
  await offer("drawing book");
  await offer("debit card");
  expect(offered()).toEqual(["drawing book", "debit card"]);
  for (const [item, to] of [["tote", "@rosa"], ["missing", "@nico"], ["debit card", "@nico"]] as const) {
    await offer(item, to);
    expect(offered()).toEqual(["drawing book", "debit card"]);
  }
  const first = world.offers[0]?.transferId;
  expect(await offer("phone")).toContain("draw back");
  expect(offered()).toEqual(["debit card", "phone"]);
  expect(world.record.filter(e => e.kind === "withdraw-offer")).toMatchObject([{ transferId: first, agent: "lucia", to: "nico" }]);
  expect(world.targets("nico").fields["take.item"]).not.toContain("drawing book");
  expect(await call("nico", "take", { item: "drawing book" })).not.toContain("You take");
  expect(labels()).toEqual(before);
  expect(await call("nico", "take", { item: "phone" })).toContain("You take");
  expect(offered()).toEqual(["debit card"]);
  expect(await offer("tote")).not.toContain("draw back");
  expect(offered()).toEqual(["debit card", "tote"]);
});

it("checking the offered phone takes it back only after the action succeeds", async () => {
  const { offer, offered, world, call } = counter();
  await offer("drawing book");
  await offer("phone");
  const use = (action: string) => call("lucia", "use", { thing: "phone", action });
  await use("transfer 10000 to @nico");
  expect(offered()).toEqual(["drawing book", "phone"]);
  await use("check balance");
  expect(world.record.some(e => e.kind === "balance")).toBe(true);
  expect(offered()).toEqual(["drawing book"]);
  expect(await call("nico", "take", { item: "phone" })).not.toContain("You take");
});

it("takes the phone back for typing or reading and frees one hand for a real shelf pickup", async () => {
  const { world, offer, offered, call, autonomy } = counter();
  await offer("phone");
  const typing = textComposer(world, "type", async p => p, () => {}, autonomy.tasks);
  typing.start("lucia", "nico", "One sec.", async () => {});
  expect(offered()).toEqual([]);
  const other = counter();
  await other.offer("phone");
  await other.call("lucia", "read", { from: "phone" });
  expect(other.offered()).toEqual([]);
  world.of("lucia").spot = world.of("nico").spot = "dairy cold case";
  await offer("drawing book");
  await offer("tote");
  const take = (item: string) => call("lucia", "take", { item });
  await take("something missing");
  expect(offered()).toEqual(["drawing book", "tote"]);
  expect(await take("La Serenísima whole milk")).toContain("basket");
  expect(offered()).toEqual(["tote"]);
});

it("leaves other people's hands alone and withdraws offers of the same device to all recipients", async () => {
  const { world, where, offer, offered, call } = counter();
  where.rosa = { moving: false, place: "dia-market" };
  world.of("rosa").spot = "checkout";
  world.addItem("nico", { id: "keys", kind: "tool", label: "keys", count: 1 });
  await call("nico", "hand", { item: "keys", to: "@lucia" });
  await offer("phone");
  await offer("phone", "@rosa");
  await offer("pen");
  expect(offered()).toEqual(["phone", "phone", "pen"]);
  await call("lucia", "use", { thing: "phone", action: "check balance" });
  expect(offered()).toEqual(["pen"]);
  expect(world.offers.find(o => o.from === "nico")?.item.label).toBe("keys");
});

it("withdraws the actual payment card after checkout succeeds and keeps the other hand free", async () => {
  const { world, offer, offered, call } = counter();
  const pay = () => call("lucia", "use", { thing: "checkout till", action: "pay basket by debit card" });
  await offer("debit card");
  await pay();
  expect(offered()).toEqual(["debit card"]);
  await call("lucia", "go", { to: "dairy cold case" });
  await call("lucia", "take", { item: "La Serenísima whole milk" });
  await call("lucia", "go", { to: "checkout" });
  await offer("pen");
  await offer("debit card");
  expect(await pay()).toContain("Paid $62");
  expect(offered()).toEqual(["pen"]);
  expect(world.of("lucia").items.some(i => i.label === "debit card")).toBe(true);
  expect(world.accounts.get("lucia")?.balance).toBe(938);
});
