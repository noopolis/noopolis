import { describe, expect, it } from "vitest";
import { checkBundles } from "./bundle-checks.ts";
import { addItem, carriedNetworks, itemPresets, readItemRef, removeItem } from "./items.ts";
import { bundleSchema, type AttachedBundle } from "./bundle-schema.ts";
import { placeSetup } from "./place-setup.ts";
import { offeredBundles, starterBundles } from "./starter-bundles.ts";

const cafe: AttachedBundle[] = [
  { bundle: "room-with-rules", params: { rules: "No dogs.", spots: ["door"], signs: ["Wifi: brewed"] } },
  { bundle: "counter-service", params: { menu: [{ item: "flat white", price: 4, use: "drink" as const }], staff: ["max"] } },
  { bundle: "seating", params: { tables: 2, terrace: 1 } },
  { bundle: "network-access", params: { networks: ["internet"] } },
];

describe("bundles", () => {
  it("lists the starters, the wardrobe and the banking bundles, and offers only those a browser run carries out", () => {
    for (const bundle of starterBundles.values()) expect(bundleSchema.parse(bundle)).toEqual(bundle);
    expect([...starterBundles.keys()]).toEqual(["open-space", "room-with-rules", "household-items", "counter-service", "work-stock", "seating", "transit-stop", "boardable-vehicle", "network-access", "machine",
      "wardrobe", "cash-machine", "payroll", "phone-banking"]);
    expect(offeredBundles("place").map((b) => b.id)).toContain("transit-stop");
    expect(offeredBundles("place").map((b) => b.id)).not.toContain("boardable-vehicle");
    expect(offeredBundles("place").map((b) => b.id)).not.toContain("wardrobe");
    expect(offeredBundles("item").map((b) => b.id)).toEqual(["network-access"]);
  });

  it("reads supplies and jobs at a work desk, and the people who work there are its staff", () => {
    const room = { bundle: "room-with-rules", params: { spots: ["window"] } };
    const params = { at: "bench", stock: ["soap 4", "cloth"], jobs: ["pack a kit: soap 2, cloth = kit, room for 3, 2m"] };
    const setup = placeSetup([room, { bundle: "work-stock", params }], { members: ["ana"] });
    expect(setup.spots.map((spot) => spot.name)).toEqual(["window", "bench"]);
    expect(setup.staff).toEqual(["ana"]);
    expect(setup.work).toEqual({ at: "bench", stock: [{ label: "soap", count: 4 }, { label: "cloth", count: 1 }],
      jobs: [{ action: "pack a kit", uses: [{ label: "soap", count: 2 }, { label: "cloth", count: 1 }], gives: { label: "kit", count: 1 }, room: 3, seconds: 120 }] });
    const wrong = { bundle: "work-stock", params: { ...params, jobs: ["pack a kit"] } };
    expect(placeSetup([room, wrong]).work?.jobs).toEqual([]);
    expect(checkBundles([room, wrong], "place")).toEqual([{ bundle: "work-stock", message: "Work stock cannot read the job “pack a kit”. Write: pack a kit: mask 2, soap 1 = kit 1, room for 3, 2m." }]);
    expect(checkBundles([room, { bundle: "work-stock", params }], "place")).toEqual([]);
  });

  it("keeps notices separate from the finite supply at the door", () => {
    expect(placeSetup(cafe).entryItems).toBeUndefined();
    const setup = placeSetup([{ bundle: "room-with-rules", params: { entryItems: [" key ", "key", " "], signs: ["Tote here"] } }]);
    expect(setup.entryItems).toEqual(["key", "key"]);
    expect(setup.signs).toEqual([{ text: "Tote here", big: false }]);
  });

  it("resolves a finite inventory at multiple surfaces without interpreting signs as objects", () => {
    const room = { bundle: "room-with-rules", params: { signs: ["A drawing of a key"], entryItems: ["bag"] } };
    const supplies = { bundle: "household-items", params: { desk: ["key", "key", " "], fridge: [" pencils "], sewingtable: ["cotton mask"] } };
    expect(checkBundles([supplies], "place")).toContainEqual({ bundle: "household-items", message: "Household items needs Room with rules on the same place." });
    expect(checkBundles([room, supplies], "place")).toEqual([]);
    expect(placeSetup([room]).placedItems).toBeUndefined();
    expect(placeSetup([room, supplies])).toMatchObject({ entryItems: ["bag"], placedItems: [
      { at: "fridge", label: "pencils" }, { at: "desk", label: "key" }, { at: "desk", label: "key" }, { at: "sewing table", label: "cotton mask" },
    ] });
  });

  it("resolves a cafe: rules in bundle order, spots, a menu sign, a staff machine per menu row", () => {
    const setup = placeSetup(cafe);
    expect(setup.space).toBe("room");
    expect(setup.quiet).toBe(1);
    expect(setup.rules).toBe("No dogs. Customers order in turn at the counter and wait for staff to call their name. Staff offer customers an item from the menu. To serve it, staff go to the counter, use the espresso machine to make the item, and call the customer to collect it.");
    expect(setup.spots).toEqual([
      { name: "door", outside: false }, { name: "counter", outside: false },
      { name: "table 1", outside: false }, { name: "table 2", outside: false }, { name: "terrace 1", outside: true },
    ]);
    expect(setup.signs).toContainEqual({ text: "Menu: flat white 4", at: "counter", big: true });
    expect(setup.staff).toEqual(["max"]);
    expect(setup.networks).toEqual(["internet"]);
    const machine = setup.things.find((thing) => thing.label === "espresso machine");
    expect(machine?.actions).toEqual([{ name: "make flat white", who: "staff", takes: 1, needs: [], gives: { label: "flat white", kind: "goods", use: "drink" } }]);
  });

  it("gives a wardrobe a wear and a take off action per garment in its list", () => {
    const wardrobe = placeSetup([{ bundle: "room-with-rules" }, { bundle: "wardrobe", params: { garments: ["coat", " umbrella ", ""] } }]).things.find((thing) => thing.label === "wardrobe");
    expect(wardrobe?.actions).toEqual([
      { name: "wear coat", who: "anyone", takes: 0, needs: [], wears: "coat" },
      { name: "wear umbrella", who: "anyone", takes: 0, needs: [], wears: "umbrella" },
      { name: "take off coat", who: "anyone", takes: 0, needs: [], takesOff: "coat" },
      { name: "take off umbrella", who: "anyone", takes: 0, needs: [], takesOff: "umbrella" },
    ]);
  });

  it("gives a vending machine a buy action that needs cash", () => {
    const setup = placeSetup([{ bundle: "open-space" }, { bundle: "machine" }]);
    expect(setup.things[0]?.actions[0]).toEqual({ name: "buy ticket", who: "anyone", takes: 0, needs: [{ label: "cash", count: 3 }], gives: { label: "ticket", kind: "token" } });
  });

  it("falls back to the place's members as staff when the counter names none", () => {
    expect(placeSetup([{ bundle: "room-with-rules" }, { bundle: "counter-service" }], { members: ["ana"] }).staff).toEqual(["ana"]);
  });

  it("checks one space per place, needs and where a bundle goes", () => {
    expect(checkBundles(cafe, "place")).toEqual([]);
    expect(checkBundles([{ bundle: "counter-service" }], "place").map((p) => p.message)).toEqual([
      "Counter service needs Room with rules on the same place.", "Add one space bundle: open space, a room with rules or a vehicle.",
    ]);
    expect(checkBundles([{ bundle: "open-space" }, { bundle: "room-with-rules" }], "place")[0]?.message).toMatch(/exactly one space bundle/);
    expect(checkBundles([{ bundle: "seating" }], "item")[0]?.message).toBe("Seating does not go on an item.");
  });
});

describe("items", () => {
  it("reads item references, moves counts and stacks money", () => {
    expect(readItemRef("cash 4")).toEqual({ label: "cash", count: 4 });
    expect(readItemRef("000 flour")).toEqual({ label: "000 flour", count: 1 });
    expect(readItemRef("flour 0000")).toEqual({ label: "flour 0000", count: 1 });
    expect(readItemRef("2 000 flour")).toEqual({ label: "000 flour", count: 2 });
    expect(readItemRef("000 flour x2")).toEqual({ label: "000 flour", count: 2 });
    expect(readItemRef("0 flour")).toEqual({ label: "flour", count: 0 });
    expect(readItemRef("Flat White")).toEqual({ label: "flat white", count: 1 });
    const wallet = [{ id: "c", kind: "money" as const, label: "cash", count: 12 }];
    const { items, taken } = removeItem(wallet, "cash", 4);
    expect(items[0]?.count).toBe(8);
    expect(taken.count).toBe(4);
    expect(addItem(items, taken)[0]?.count).toBe(12);
    expect(() => removeItem(wallet, "cash", 20)).toThrow("You do not hold cash 20.");
  });

  it("makes a phone network access you carry", () => {
    const phone = itemPresets.phone?.();
    expect(phone && carriedNetworks([{ id: "p", ...phone }])).toEqual([{ recipe: "internet", item: "phone" }]);
  });
});
