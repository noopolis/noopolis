import { expect, it } from "vitest";
import { collectHold, pickShelfItem, releaseHoldTo, reserveItemFor, returnBasketItem } from "./society-shop-browse.ts";
import { shopFixture } from "./society-shop-fixture.ts";

function setup() {
  const { world, call } = shopFixture();
  const floor = world.shopFloor(world.placeOf("lucia"))!;
  const aisle = floor.sections.find(s => s.id === "aisle-2")!;
  const flour = aisle.items.find(s => s.category === "flour")!;
  return { world, call, floor, aisle, flour };
}

it("requires every specified qualifier at the shelf, including a numeric grade", async () => {
  const { world, call, floor, flour } = setup();
  await call("lucia", "go", { to: "aisle 2" });
  for (const item of ["000 flour", "00", "Pureza 000 flour", "self-raising flour", "flourish", "olive oil"]) {
    expect(await call("lucia", "take", { item }), item).toContain("on the shelves here");
  }
  expect(world.record.some(e => e.kind === "pick")).toBe(false);
  expect(flour.stock).toBe(5);
  expect(floor.baskets.has("lucia")).toBe(false);
  expect(await call("lucia", "take", { item: "0000 flour" })).toContain("Pureza 0000 flour");
  expect(await call("lucia", "hand", { item: "000 flour", to: "shelf" })).toContain("No 000 flour");
  expect(flour.stock).toBe(4);
  expect(await call("lucia", "hand", { item: "Pureza flour", to: "shelf" })).toContain("back on the shelf");
  expect(flour.stock).toBe(5);
});

it("does not silently replace a specified brand with another in stock", () => {
  const { floor } = setup();
  const dairy = floor.sections.find(s => s.id === "dairy")!;
  const take = (q: string) => pickShelfItem(floor, "lucia", dairy, q, 520);
  expect(take("milk").text).toContain("Multiple options");
  expect(take("skim milk").ok).toBe(false);
  expect(take("House milk").picked?.price).toBe(54);
  expect(take("Serenisima milk").picked?.price).toBe(62);
  dairy.items.find(i => i.price === 62)!.stock = 0;
  expect(take("La Serenísima milk").text).toContain("out of stock");
  expect(pickShelfItem(floor, "rosa", dairy, "milk", 520).picked?.price).toBe(54);
});

it("preserves the requested detail from reservation to collection, release and return", () => {
  const { floor, flour } = setup();
  expect(reserveItemFor(floor, "000 flour", "Lucia").ok).toBe(false);
  expect(reserveItemFor(floor, "0000 flour", "Lucia").ok).toBe(true);
  expect(collectHold(floor, "lucia", "Lucía Vega", "reserved 000 flour").ok).toBe(false);
  expect(releaseHoldTo(floor, "000 flour for Lucia", "rosa", "Rosa", true).ok).toBe(false);
  expect(floor.baskets.size).toBe(0);
  expect(collectHold(floor, "lucia", "Lucía Vega", "reserved Pureza flour").ok).toBe(true);
  expect(returnBasketItem(floor, "lucia", "reserved 0000 flour", "checkout").ok).toBe(true);
  expect(releaseHoldTo(floor, "0000 flour for Lucia", "rosa", "Rosa", true).ok).toBe(true);
  expect(floor.baskets.size).toBe(0);
  expect(collectHold(floor, "other", "Rosa", "reserved 0000 flour").ok).toBe(false);
  expect(collectHold(floor, "rosa", "Rosa", "reserved 0000 flour").ok).toBe(true);
  expect(floor.baskets.get("rosa")?.[0]?.item).toBe(flour);
  expect(flour.stock).toBe(4);
});
