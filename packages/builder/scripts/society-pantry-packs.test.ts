import { expect, it } from "vitest";
import { createPantrySystem } from "./society-pantry.ts";
import { shopFixture } from "./society-shop-fixture.ts";

it("unpacks the actual shelf labels without turning substitutes into missing groceries", () => {
  const { world } = shopFixture();
  const shop = world.shopFloor(world.placeOf("lucia"));
  if (!shop) throw Error("No grocery shop");
  const goods = shop.sections.flatMap(s => s.items);
  const pantry = createPantrySystem({ homes: ["home"], seed: "almagro" });
  const shelf = (id: string) => {
    const product = goods.find(g => g.id === id);
    if (!product) throw Error("No such stock " + id);
    return product.label;
  };
  const before = pantry.stockOf("home");
  if (!before) throw Error("Missing household");
  expect(pantry.contents("home")).not.toMatch(/butter|yogurt|crackers|oil|tomato puree/);
  pantry.restock("home", ["oil-dia", "crackers-dia", "tomato-campagnola", "butter-ilolay", "yogurt-ser", "eggs"].map(shelf));
  expect(pantry.stockOf("home")).toEqual({ ...before, butter: 1, yogurt: 1, oil: 1, crackers: 1, "tomato puree": 1, eggs: before.eggs + 6 });
  expect(pantry.contents("home")).toContain("eggs " + (before.eggs + 6));
  expect(pantry.contents("home")).toContain("oil 1");
});

it("cannot cook oil as a vegetable or pour butter as milk, but a packet of crackers is a snack", () => {
  const pantry = createPantrySystem({ homes: ["flat"], seed: "example" });
  for (const kind of ["vegetables", "pasta", "lentils", "eggs", "milk", "flour", "bread", "fruit"]) {
    for (let i = 0; i < 20; i++) pantry.consume("flat", kind);
  }
  pantry.restock("flat", ["Día sunflower oil", "Ilolay butter", "motor oil"]);
  expect(pantry.claim("flat", "cook", "one")).toEqual(expect.stringContaining("No free portion"));
  expect(pantry.claim("flat", "eat", "two")).toEqual(expect.stringContaining("No free portion"));
  pantry.restock("flat", ["water crackers"]);
  expect(pantry.claim("flat", "get snack", "three")).toEqual({ ingredient: "crackers" });
  pantry.settle("three", true);
  expect(pantry.stockOf("flat")).toMatchObject({ crackers: 0, butter: 1, oil: 1, milk: 0, vegetables: 0 });
});

it("does not invent eggs from missing, fractional or unsafe package counts", () => {
  const pantry = createPantrySystem({ homes: ["flat"], seed: "example" });
  const before = pantry.stockOf("flat");
  for (const count of [0, -1, 0.5, NaN, Number.MAX_SAFE_INTEGER]) pantry.restock("flat", [{ label: "half-dozen eggs", count }]);
  expect(pantry.stockOf("flat")).toEqual(before);
});
