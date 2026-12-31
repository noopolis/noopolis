import { expect, test } from "vitest";
import { decisionSchema, decisionTools, guidedDecision, readDecision, type DecisionTargets } from "./chat-decision.ts";
import { addShelfChoices, openHandChoices, movedThisDecision, sentThisDecision } from "./society-choice-history.ts";
import { shopFixture } from "./society-shop-fixture.ts";
import type { Offer, WorldEntry } from "./society-world-types.ts";

const hand = { type: "function" as const, function: { name: "hand", description: "Offer or leave", parameters: {
  type: "object", required: ["item", "to"], properties: { item: { type: "string" }, to: { type: "string" } },
} } };
const choices = (targets: DecisionTargets) => decisionTools([hand], targets);
const allowed = (targets: DecisionTargets, item: string, to: string) =>
  !!readDecision(JSON.stringify({ name: "hand", arguments: { item, to } }), choices(targets), true);
const handles = new Map([["b", "bea"], ["c", "carl"]]);
const book: Offer = { from: "a", to: "b", item: { id: "one", label: "book", kind: "tool", count: 1 }, place: "flat", minute: 340 };
const menu = (items: string[], to: string[], offers: Offer[]) =>
  openHandChoices({ fields: { "hand.item": items, "hand.to": to } }, offers, handles, "a");

test("only suppress the pending pair in both decoders and keep a different cash amount", async () => {
  const cash: Offer = { ...book, to: "c", item: { kind: "money", id: "notes", label: "cash", count: 10 } };
  const targets = menu(["book", "cash 5", "cash 10"], ["@bea", "@carl", "desk"], [book, cash]);
  expect(allowed(targets, "book", "@bea")).toBe(false);
  expect(allowed(targets, "book", "@carl")).toBe(true);
  expect(allowed(targets, "book", "desk")).toBe(true);
  expect(allowed(targets, "cash 10", "@carl")).toBe(false);
  expect(allowed(targets, "cash 5", "@carl")).toBe(true);
  expect(allowed(targets, "cash 10", "@bea")).toBe(true);
  const tools = choices(targets);
  expect(decisionSchema(tools)).toMatchObject({ anyOf: [
    { properties: { arguments: { properties: { item: { enum: ["book"] }, to: { enum: ["@carl", "desk"] } } } } },
    {}, {},
  ] });
  const menus: string[][] = [];
  const pick = await guidedDecision({ async choose(_, options) { menus.push([...options]); return options[0] ?? ""; },
    async write() { throw Error("unbounded target"); } }, tools, 20);
  expect(pick.arguments).toEqual({ item: "book", to: "@carl" });
  expect(menus[2]).toHaveLength(2);
});

test("exhausted or unavailable hands stay closed, and a shelf can receive only returnable goods", async () => {
  const t = menu(["book"], ["@bea"], [book]);
  expect(choices(t)).toEqual([]);
  addShelfChoices(t, ["milk"]);
  expect(allowed(t, "book", "shelf")).toBe(false);
  expect(allowed(t, "milk", "shelf")).toBe(true);
  const both = menu(["book", "milk", "mask"], ["@bea", "@carl"], [book]);
  addShelfChoices(both, ["milk", "bread"]);
  expect(allowed(both, "book", "@bea")).toBe(false);
  expect(allowed(both, "book", "@carl")).toBe(true);
  expect(allowed(both, "bread", "@carl")).toBe(false);
  expect(allowed(both, "milk", "@carl")).toBe(true);
  expect(allowed(both, "milk", "shelf")).toBe(true);
  expect(allowed(both, "mask", "shelf")).toBe(false);
  both.unavailable = ["hand"];
  addShelfChoices(both, ["noodles"]);
  expect(choices(both)).toEqual([]);
  const { world, call } = shopFixture([]);
  const milk = "La Serenísima whole milk";
  await call("lucia", "go", { to: "dairy" });
  await call("lucia", "take", { item: milk });
  expect(allowed(world.targets("lucia"), milk, "shelf")).toBe(true);
  expect(allowed(world.targets("lucia"), "debit card", "shelf")).toBe(false);
});

test("the schema and parser offer exactly the available item and destination pairs", () => {
  const subset = (values: string[], n: number) => values.filter((_, i) => n & 1 << i);
  const items = ["book", "card"], people = ["@bea", "@carl"];
  const pairs = items.flatMap(item => people.map(to => ({ item, to })));
  const offers = pairs.map(({ item, to }) => ({ ...book, to: to === "@bea" ? "b" : "c", item: { ...book.item, label: item } }));
  // Two items, two people, two shelf returns, four possible open offers.
  for (let n = 0; n < 1024; ++n) {
    const held = subset(items, n), near = subset(people, n >> 2), shelf = subset(items, n >> 4);
    for (const drop of [[], ["desk"]]) {
      const pending = offers.filter((_, i) => n >> 6 & 1 << i);
      const destinations = [...near, ...drop];
      const targets = menu(held.length ? held : ["none"], destinations.length ? destinations : ["none"], pending);
      if (shelf.length) addShelfChoices(targets, shelf);
      const valid = new Set<string>();
      for (const item of items) {
        if (shelf.includes(item)) valid.add(item + " shelf");
        if (!held.includes(item)) continue;
        for (const to of destinations) {
          if (!pending.some(o => o.item.label === item && "@" + handles.get(o.to) === to)) valid.add(item + " " + to);
        }
      }
      const schema = decisionSchema(choices(targets)) as { anyOf: {
        properties: { arguments: { properties: { item: { enum: string[] }; to: { enum: string[] } } } };
      }[] };
      const parsed = new Set<string>();
      for (const { properties } of schema.anyOf) {
        const args = properties.arguments.properties;
        for (const item of args.item.enum) for (const to of args.to.enum) parsed.add(item + " " + to);
      }
      expect(parsed).toEqual(valid);
      for (const item of items) for (const to of [...people, "shelf", "desk"])
        expect(allowed(targets, item, to)).toBe(valid.has(item + " " + to));
    }
  }
});

test("only a posted account transfer in the same open decision suppresses its exact retry", () => {
  const wake: WorldEntry = { minute: 0, time: "00:00", tick: 5, kind: "wake", agent: "a" };
  const entry = { ...wake, kind: "bank", party: "b", from: "account", to: "person", sum: 10, action: "transfer 10 to Bob" };
  const sent = (...rows: WorldEntry[]) => sentThisDecision(rows, "a", 5);
  expect(sent(wake, entry, { ...entry, party: "c" }, { ...wake, agent: "c" })).toEqual(new Map([["b", new Set([10])], ["c", new Set([10])]]));
  for (const boundary of ["wake", "session", "decided"]) expect(sent(wake, entry, { ...wake, kind: boundary }).size).toBe(0);
  for (const patch of [{ tick: 4 }, { agent: "b" }, { action: "wage" }, { from: "cash" }, { kind: "verb" }])
    expect(sent(wake, { ...entry, ...patch }).size).toBe(0);
  expect(sent(entry).size).toBe(0);
  expect(sentThisDecision([wake, entry, { ...wake, agent: "b", tick: 6 }], "a", 6).get("b")).toEqual(new Set([10]));
  expect(sentThisDecision([wake, entry, { ...wake, tick: 6 }], "a", 6).size).toBe(0);
});

test("movement uses only this resident's successful moves since waking, ignoring waits and refusals", () => {
  const wake: WorldEntry = { minute: 0, time: "00:00", tick: 5, kind: "wake", agent: "a" };
  const move = { ...wake, kind: "verb", verb: "go", ok: true };
  const moved = (...rows: WorldEntry[]) => movedThisDecision(rows, "a", 5);
  expect(moved(wake, move, { ...wake, agent: "b" })).toBe(true);
  expect(moved(wake, { ...move, verb: "leave" })).toBe(true);
  expect(moved(move)).toBe(false);
  for (const kind of ["wake", "decided", "session"]) expect(moved(wake, move, { ...wake, kind })).toBe(false);
  for (const fields of [{ ok: false }, { effect: "wait" }, { verb: "take" }, { tick: 4 }, { agent: "b" }])
    expect(moved(wake, { ...move, ...fields })).toBe(false);
});

test("a fresh kitchen offer reserves the object or amount only until the decision ends", async () => {
  const { world, where, call } = shopFixture();
  for (const id of ["lucia", "nico"]) {
    where[id] = { place: "home-vega", moving: false };
    world.of(id).spot = "kitchen";
  }
  world.addItem("lucia", { id: "cash", label: "cash", kind: "money", count: 8 });
  const deposit = (item: string) => allowed(world.targets("lucia"), item, "here");
  expect(deposit("debit card")).toBe(true);
  world.log("wake", { agent: "lucia" });
  expect(await call("lucia", "hand", { item: "debit card", to: "@nico" })).toContain("hold out");
  expect(deposit("debit card")).toBe(false);
  expect(await call("lucia", "hand", { item: "cash 3", to: "@nico" })).toContain("hold out");
  expect(deposit("cash 5")).toBe(true);
  expect(deposit("cash 6")).toBe(false);
  expect(allowed(world.targets("lucia"), "cash 6", "@nico")).toBe(true);
  expect(await call("lucia", "hand", { item: "debit card", to: "table" })).toContain("holding out");
  world.log("decided", { agent: "lucia" });
  for (const item of ["debit card", "cash 6"]) expect(deposit(item)).toBe(true);
});
