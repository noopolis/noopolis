import { describe, expect, it } from "vitest";
import { holdingAt, type Item } from "@noopolis/model";
import type { AgentMindSpec, MindRules, Whereabouts, WorldView } from "./society-bodies.ts";
import { trackHoldings } from "./society-loadout.ts";
import { bankErrand } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const card = (label: string): Item => ({ id: label, kind: "token", label, count: 1 });
const bank = { balance: 50, creditLimit: 100 };

/** A bank lobby with a cash machine, and one agent of each body: fixed rules, seeded rules and a model. */
function town(packages: string[] = ["banking"], clothing = true) {
  const clock = { tick: 0 };
  const where: Record<string, Whereabouts> = { ana: { place: "lobby", moving: false }, bo: { place: "lobby", moving: false }, cy: { place: "lobby", moving: false } };
  const view: WorldView = { time: "10:00", minute: 600, get tick() { return clock.tick; }, places: [], where: (id) => where[id] ?? { moving: false } };
  const body = (id: string, rules: MindRules, kind: "mechanical" | "llm" = "mechanical"): AgentMindSpec => ({
    id, name: id, body: kind, rules, voice: false, home: "home", bank,
    items: [{ id: id + "-cash", kind: "money", label: "cash", count: 2 }, card("debit card")], clothes: { top: "shirt" },
  });
  const agents = [body("ana", "deterministic"), body("bo", "stochastic"), body("cy", "deterministic", "llm")];
  const places = [worldPlace({ id: "lobby", name: "Bank lobby", kind: "work", bundles: [{ bundle: "room-with-rules" }, { bundle: "cash-machine", params: { limit: 40 } }] }, packages)];
  const world = createWorld({ seed: "run-1", agents, places, view, packages, wake: () => undefined, ...(clothing && { clothing: { coatBelowC: 12, umbrellaFrom: 1 } }) });
  world.settle(new Map());
  return { world, clock, holdings: trackHoldings(world, clothing), agents };
}

describe("live edits in a run", () => {
  it("changes the running world for every kind of body and records each edit as an operator edit", () => {
    const { world, clock, holdings, agents } = town();
    clock.tick = 5;
    for (const id of ["ana", "bo", "cy"]) holdings.edit(id, { op: "card", card: "debit card", on: false });
    holdings.edit("cy", { op: "add", item: { id: "paper", kind: "goods", label: "newspaper", count: 1 } });
    holdings.edit("cy", { op: "wear", garment: "coat" });
    // Without a debit card the machine pays nobody out, fixed or seeded rules alike.
    for (const spec of agents.slice(0, 2)) expect(bankErrand(world, spec, 1, "run-1", () => undefined)).toBeUndefined();
    expect(world.wakeInput("cy", { reach: [], posts: [], messages: 0 }).holding).toEqual(["cash 2", "newspaper"]);
    expect(world.of("cy").clothes).toEqual({ top: "shirt", outerwear: "coat" });
    const edits = world.record.filter((entry) => entry.kind === "edit");
    expect(edits).toHaveLength(5);
    expect(edits[4]).toMatchObject({ kind: "edit", by: "operator", agent: "cy", tick: 5, edit: { op: "wear", garment: "coat" }, holding: { clothes: { top: "shirt", outerwear: "coat" } } });
  });

  it("replays what an agent held at each tick from the record alone", () => {
    const { world, clock, holdings } = town();
    const opening = holdings.now("ana");
    clock.tick = 3;
    world.addItem("ana", { id: "bun", kind: "goods", label: "bun", count: 1 });
    holdings.note();
    clock.tick = 7;
    holdings.edit("ana", { op: "count", item: "ana-cash", count: 9 });
    const record = JSON.parse(JSON.stringify(world.record)) as typeof world.record;
    expect(holdingAt(opening, record, "ana", 2)).toEqual(opening);
    expect(holdingAt(opening, record, "ana", 3)?.items.map((item) => item.label)).toEqual(["cash", "debit card", "bun"]);
    expect(holdingAt(opening, record, "ana", 7)?.items[0]?.count).toBe(9);
    expect(holdings.at("ana", 6)).toEqual(holdingAt(opening, record, "ana", 6));
    expect(holdings.at("ana", 7)).toEqual(holdings.now("ana"));
  });

  it("hands each change of clothes on once, at the tick it was made, whoever made it", () => {
    const { world, clock, holdings } = town();
    clock.tick = 4;
    world.dress("ana", { wears: "umbrella" }, "wardrobe");
    clock.tick = 6;
    holdings.note();
    expect(holdings.worn()).toEqual([{ agent: "ana", tick: 4, clothes: { top: "shirt", accessory: "umbrella" } }]);
    clock.tick = 8;
    holdings.edit("bo", { op: "wear", garment: "hat" });
    expect(holdings.worn()).toEqual([{ agent: "bo", tick: 8, clothes: { top: "shirt", head: "hat" } }]);
    expect(holdings.worn()).toEqual([]);
    expect(town([], false).holdings.worn()).toEqual([]);
  });

  it("refuses parts the city has not installed", () => {
    const { holdings } = town([], false);
    expect(holdings.now("ana")).toEqual({ items: expect.any(Array) });
    expect(() => holdings.edit("ana", { op: "wear", garment: "coat" })).toThrow(/Clothing is not installed/);
    expect(() => holdings.edit("ana", { op: "card", card: "credit card", on: true })).toThrow(/Banking is not installed/);
  });
});
