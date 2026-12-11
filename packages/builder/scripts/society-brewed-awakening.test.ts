// Brewed Awakening as the scene ships it: Gus, on fixed rules, walks up to the counter and pays for his coffee by
// card through the same useThing every body uses (docs/banking.md); the till still takes his cash.
import { describe, expect, it } from "vitest";
import type { Society } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { shopErrand } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

describe("Brewed Awakening's counter", () => {
  it("takes Gus's debit card for his coffee, and cash at the till", () => {
    const scene = registryDocument("society/scene-brewed-awakening") as Society;
    const cafe = scene.teams.find((team) => team.id === "brewed-awakening"), gus = scene.people.find((person) => person.id === "gus-ledger");
    expect(cafe && gus).toBeTruthy();
    const packages = ["banking"];
    const where: Record<string, Whereabouts> = Object.fromEntries(["gus-ledger", "crema-12", "max-blackwood"].map((id) => [id, { place: "brewed-awakening", moving: false }]));
    const view: WorldView = { time: "07:15", minute: 435, places: [], where: (id) => where[id] ?? { moving: false } };
    const crew = (id: string, name: string, stationary = false): AgentMindSpec =>
      ({ id, name, body: "mechanical", rules: "deterministic", voice: false, home: "brewed-awakening", ...(stationary && { stationary }) });
    const agents: AgentMindSpec[] = [crew("crema-12", "Crema-12", true), crew("max-blackwood", "Max Blackwood"),
      { id: "gus-ledger", name: "Gus Ledger", body: "mechanical", rules: "deterministic", voice: false, home: "home-ledger", items: gus!.items ?? [], bank: { balance: gus!.bank?.balance ?? 0, creditLimit: 0 } }];
    const place = worldPlace({ id: cafe!.id, name: cafe!.name, kind: "shop", members: ["crema-12", "max-blackwood"], bundles: cafe!.bundles ?? [] }, packages);
    const world = createWorld({ seed: "run-1", agents, places: [place], view, packages, wake: () => {} });
    world.settle(new Map([["gus-ledger", "home-ledger"]]));
    const told = shopErrand(world, agents[2]!, 0, "run-1", () => {});
    const things = world.wakeInput("gus-ledger", { reach: [], posts: [], messages: 0 }).things.join(" | ");
    expect(things).toMatch(/card reader at the counter: pay for espresso by debit card/);
    expect(things).toMatch(/till at the counter: pay for espresso in cash/);
    expect(told).toMatch(/by debit card/);
    expect(world.record.filter((entry) => entry.kind === "bank")).toMatchObject([{ agent: "gus-ledger", from: "debit", to: "place", sum: 3 }]);
  });
});
