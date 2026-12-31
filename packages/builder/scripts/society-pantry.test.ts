import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, itemText, wakeParts, type Item } from "@noopolis/model";
import { mind, setup } from "./society-autonomy-fixture.ts";
import { createCognitionBridge } from "./society-cognition-bridge.ts";
import { createPantrySystem } from "./society-pantry.ts";
import { handoffTools } from "./society-handoff.ts";
import { groundedSituation } from "./society-turn-evidence.ts";

const flat = "flat";
const loaf: Item = { id: "loaf", kind: "goods", label: "fresh bread", count: 1 };
const parcel: Item = { ...loaf, delivery: { agent: "alma", name: "Alma Ruiz" } };
const eggs: Item = { id: "carton", kind: "goods", label: "6 eggs", count: 1 };
const kitchen = () => createPantrySystem({ homes: [flat, "other"], seed: "kitchen" });
const source = { agent: "diego", taskId: "store" };

function family(pantry = true) {
  const connection: { bridge?: ReturnType<typeof createCognitionBridge> } = {};
  const { world, agents, view } = setup(undefined, id => connection.bridge?.shelf(id));
  const bridge = createCognitionBridge({ mind, agents, view, homes: [flat], seed: "family", world: () => world,
    mindConfig: { overrides: { pantry } }, track: work => work, askS2: () => null });
  connection.bridge = bridge;
  const lucia = agents.find(a => a.id === "lucia");
  if (!lucia) throw Error("Fixture missing");
  for (const id of ["diego", "lucia", "alma"]) world.of(id).spot = "kitchen";
  const act = (id: string) => handoffTools({ world, acted() {}, wake() {} }, id, (params, key) => String(Reflect.get(params, key) ?? ""));
  const prompt = () => {
    const parts = wakeParts(world.wakeInput("lucia", { posts: [], messages: 0, reach: [] }));
    return [groundedSituation(parts, world, lucia, view), parts.news.join(" ")];
  };
  const tick = (n: number) => Object.assign(view, { tick: n, simTimeSec: n });
  const storeAt = (agent: string, taskId: string, at: number) => {
    const work = { agent, taskId, place: flat, room: "kitchen", thing: "table", action: "unpack all groceries", durationSec: 3 };
    tick(at);
    world.log("used", work);
    tick(at + 3);
    world.log("task_end", { ...work, status: "completed", expectsUnpack: true });
    bridge.onUse(agent, "table", work.action, taskId);
    tick(at + 4);
  };
  const audit = () => auditBehavior(buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 100 }));
  return { world, bridge, act, prompt, tick, storeAt, audit };
}

it("lets someone else recover a parcel from a completed task, return it and hand it on once", () => {
  const { world, act, prompt, tick, storeAt, audit, bridge } = family();
  tick(1);
  world.log("bank", { agent: "diego", place: "shop", action: "pay basket in cash", goods: [{ label: parcel.label, count: 1, forAgent: "alma" }] });
  world.addItem("diego", parcel);
  storeAt("diego", "unpack", 2);
  expect(world.of("diego").items).toEqual([]);
  const label = itemText(parcel), name = label + " from pantry";
  const targets = () => world.targets("lucia").fields["take.item"];
  const take = (item = name) => act("lucia").take({ item });
  expect(bridge.inspectPantry("lucia", flat)).toContain(label);
  expect(targets()).toContain(name);
  for (const text of prompt()) expect(text).toContain(name);
  world.of("lucia").spot = "living room";
  expect(targets()).not.toContain(name);
  for (const text of prompt()) expect(text).not.toContain(name);
  expect(take()).toContain("no such whole package");
  world.of("lucia").spot = "kitchen";
  expect(take("bread from the pantry")).toContain("You take");
  expect(targets()).not.toContain(name);
  expect(world.of("lucia").items).toEqual([parcel]);
  expect(take()).toContain("no such whole package");
  storeAt("lucia", "again", 7);
  expect(take()).toContain("You take");
  tick(13);
  expect(act("lucia").hand({ item: label, to: "@alma" })).toContain("hold out");
  tick(14);
  expect(act("alma").take({ item: label })).toContain("You take");
  expect(world.of("alma").items).toEqual([parcel]);
  expect(world.of("lucia").items).toEqual([]);
  expect(bridge.shelf("lucia")?.available(flat)).toEqual([]);
  const record = audit();
  expect(record.storage).toMatchObject({ verified: 2, errors: [], withdrawals: [{ valid: true }, { valid: true }] });
  expect(record.transfers.inconsistent).toEqual([]);
  expect(record.transfers.unmatched).toEqual([]);
  expect(record.itemHistory).toHaveLength(1);
  expect(record.itemHistory[0]?.steps.map(s => s.kind)).toEqual(["purchased", "unpacked", "retrieved", "unpacked", "retrieved", "received"]);
});

it("prefers offered or loose groceries unless the shopper explicitly names the pantry", () => {
  const { world, act, storeAt } = family();
  world.addItem("diego", parcel);
  storeAt("diego", "unpack", 1);
  world.addItem("diego", loaf);
  act("diego").hand({ item: "bread", to: "@lucia" });
  expect(act("lucia").take({ item: "bread" })).toContain("from Diego");
  act("lucia").hand({ item: "bread", to: "here" });
  expect(act("lucia").take({ item: "bread from pantry" })).toContain("Alma");
  expect(world.left.map(l => l.item)).toContainEqual(loaf);
  expect(act("lucia").take({ item: "bread" })).toContain("You take");
  expect(world.of("lucia").items.map(itemText).sort()).toEqual([loaf.label, itemText(parcel)]);
});

it("never reads starting stock as packaged goods, or exposes packages for a disabled pantry", () => {
  const p = kitchen();
  expect(p.shelf.available(flat)).toEqual([]);
  p.restock(flat, ["bread", eggs]);
  expect(p.shelf.available(flat)).toEqual([]);
  const { world, act, storeAt, bridge } = family(false);
  world.addItem("diego", loaf);
  storeAt("diego", "unpack", 1);
  expect(bridge.shelf("lucia")).toBeUndefined();
  expect(world.targets("lucia").fields["take.item"]).not.toContain("fresh bread from pantry");
  expect(act("lucia").take({ item: "bread from pantry" })).toContain("no such whole package");
});

it("protects pending meals, restores cancellations and refuses a stale selection after consumption", () => {
  const p = kitchen();
  while (p.consume(flat, "bread")) { /* no starting portions */ }
  p.restock(flat, [loaf], source);
  const option = p.shelf.available(flat)[0];
  if (!option) throw Error("Missing loaf");
  const get = (count = 1) => p.shelf.withdraw(flat, "lucia", option, count);
  expect(p.shelf.withdraw("other", "lucia", option, 1)).toBeUndefined();
  for (const count of [0, -1, 0.5, 2, NaN]) expect(get(count)).toBeUndefined();
  expect(p.claim(flat, "eat", "meal")).toEqual({ ingredient: "bread" });
  expect(p.shelf.available(flat)).toEqual([]);
  expect(get()).toBeUndefined();
  p.settle("meal", false);
  expect(p.shelf.available(flat)).toEqual([option]);
  p.claim(flat, "eat", "next");
  p.settle("next", true);
  expect(get()).toBeUndefined();
  p.restock(flat, [loaf], { ...source, taskId: "later" });
  expect(get()).toBeUndefined();
  expect(p.stockOf(flat)?.bread).toBe(1);
});

it("picks and gives a single carton whose label starts with a number", () => {
  const { world, act, storeAt, audit } = family();
  world.addItem("diego", eggs);
  storeAt("diego", "unpack", 1);
  expect(act("lucia").take({ item: "6 eggs from pantry" })).toContain("You take");
  expect(act("lucia").hand({ item: "6 eggs", to: "@alma" })).toContain("hold out");
  expect(act("alma").take({ item: "6 eggs" })).toContain("You take");
  expect(world.of("alma").items).toEqual([eggs]);
  expect(audit().storage).toMatchObject({ errors: [], withdrawals: [{ valid: true, count: 1, units: 6 }] });
});

it("uses loose stock first, then opens the oldest carton and cannot reseal it", () => {
  const p = kitchen();
  while (p.consume(flat, "eggs")) { /* no starting portions */ }
  p.restock(flat, ["egg"]);
  p.restock(flat, [{ ...eggs, count: 2 }], source);
  p.restock(flat, [eggs], { ...source, taskId: "new" });
  const counts = () => p.shelf.available(flat).map(s => [s.taskId, s.item.count]);
  p.consume(flat, "eggs");
  expect(counts()).toEqual([["new", 1], ["store", 2]]);
  p.consume(flat, "eggs");
  expect(counts()).toEqual([["new", 1], ["store", 1]]);
  p.restock(flat, ["egg"]);
  expect(counts()).toEqual([["new", 1], ["store", 1]]);
  for (const batch of p.shelf.available(flat)) {
    expect(p.shelf.withdraw(flat, "lucia", batch, 1)).toEqual(eggs);
    expect(p.shelf.withdraw(flat, "lucia", batch, 1)).toBeUndefined();
  }
  expect(p.stockOf(flat)?.eggs).toBe(6);
  expect(counts()).toEqual([]);
});

it("reports the ingredient that ran out and distinguishes portions still in use", () => {
  for (const [ingredient, action] of [["yerba", "make mate"], ["coffee", "make coffee"], ["tea", "make tea"]] as const) {
    const pantry = kitchen();
    while (pantry.consume(flat, ingredient)) { /* use the opening supply */ }
    const unavailable = "No free portion. Out of " + ingredient + ".";
    expect(pantry.claim(flat, action, "attempt")).toBe(unavailable);
    pantry.restock(flat, [ingredient]);
    expect(pantry.claim(flat, action, "brew")).toEqual({ ingredient });
    expect(pantry.claim(flat, action, "other")).toBe("No free portion. The last portions of " + ingredient + " are in use.");
    pantry.settle("brew", false);
    expect(pantry.claim(flat, action, "retry")).toEqual({ ingredient });
    pantry.settle("retry", true);
    expect(pantry.claim(flat, action, "last")).toBe(unavailable);
  }
});

it("shows only missing meal options and distinguishes the item another cook has claimed", () => {
  const pantry = kitchen();
  for (const ingredient of ["vegetables", "lentils", "pasta"]) {
    while (pantry.consume(flat, ingredient)) { /* empty the shelves */ }
  }
  pantry.restock(flat, ["lentils"]);
  expect(pantry.claim(flat, "heat food", "other")).toEqual({ ingredient: "lentils" });
  expect(pantry.claim(flat, "heat food", "mine")).toBe("No free portion. Out of vegetables and pasta. The last portions of lentils are in use.");
  expect(pantry.claim("missing", "heat food", "away")).toBeUndefined();
});
