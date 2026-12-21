import { describe, expect, it } from "vitest";
import { replayAccounts } from "@noopolis/model";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { shopErrand, useThing } from "./society-use.ts";
import { payroll } from "./society-wages.ts";
import { createWorld, worldPlace } from "./society-world.ts";

/** A bakery with payroll where Max and Ida work, a kiosk that sells by card, and Ana, a customer with a debit card. */
function town(options: { till?: number; packages?: string[] } = {}) {
  const packages = options.packages ?? ["banking"];
  const where: Record<string, Whereabouts> = { ana: { place: "bakery", moving: false } };
  const view: WorldView = { time: "17:00", minute: 1020, places: [], where: (id) => where[id] ?? { moving: false } };
  const bank = { balance: 10, creditLimit: 0 };
  const agents: AgentMindSpec[] = [
    { id: "max", name: "Max Weber", body: "mechanical", rules: "deterministic", voice: false, home: "home", bank },
    { id: "ida", name: "Ida Noor", body: "llm", rules: "deterministic", voice: false, home: "home", bank },
    { id: "ana", name: "Ana Lima", body: "mechanical", rules: "stochastic", voice: false, home: "home", bank: { balance: 50, creditLimit: 0 },
      items: [{ id: "d", kind: "token", label: "debit card", count: 1 }] },
  ];
  const places = [
    worldPlace({ id: "bakery", name: "Bakery", kind: "shop", members: ["max", "ida"], bundles: [
      { bundle: "open-space" }, { bundle: "machine", params: { machine: "bread machine", menu: [{ item: "bread", price: 45 }] } },
      { bundle: "payroll", params: { till: options.till ?? 100, wage: 30, payday: 18 } },
    ] }, packages),
  ];
  const woken: string[] = [];
  const world = createWorld({ seed: "run-1", agents, places, view, packages, wake: (id, why) => woken.push(id + ": " + why) });
  world.settle(new Map());
  const lines: string[] = [];
  return { world, view, where, woken, lines, pay: payroll(world, (staff, text) => lines.push(world.nameOf(staff) + " " + text)) };
}

const bankEntries = (record: readonly { kind: string }[]) => record.filter((entry) => entry.kind === "bank");

describe("wages", () => {
  it("pays each staff member from the till once a day at the payday hour, and the record replays it", () => {
    const { world, pay, woken, lines } = town();
    pay(1020);
    pay(1079);
    expect(bankEntries(world.record)).toEqual([]);
    pay(1085);
    pay(1200);
    expect(world.accounts.get("place:bakery")?.balance).toBe(40);
    expect([world.accounts.get("max")?.balance, world.accounts.get("ida")?.balance]).toEqual([40, 40]);
    expect(bankEntries(world.record)).toMatchObject([
      { agent: "place:bakery", from: "account", to: "person", sum: 30, party: "max" },
      { agent: "place:bakery", from: "account", to: "person", sum: 30, party: "ida" },
    ]);
    expect(woken).toContain("ida: Bakery paid your wage of 30");
    expect(world.wakeInput("ida", { reach: [], posts: [], messages: 0 }).news.notes).toEqual(["Bakery paid your wage of 30"]);
    expect(replayAccounts(world.opening, world.record)).toEqual(world.accounts);
    expect(lines).toEqual(["Max Weber is paid a wage of 30 by Bakery (its till now holds 70)", "Ida Noor is paid a wage of 30 by Bakery (its till now holds 40)"]);
  });

  it("pays again the next day across midnight, from what card sales put in the till", () => {
    const { world, pay } = town({ till: 60 });
    pay(1000);
    pay(1100);
    expect(useThing(world, "ana", "bread machine", "buy bread by debit card", () => {})).toBe("Done: buy bread by debit card. You now hold bread.");
    pay(1430);
    pay(10);
    pay(1090);
    expect(world.accounts.get("place:bakery")?.balance).toBe(15);
    expect(world.accounts.get("max")?.balance).toBe(70);
    expect(world.accounts.get("ida")?.balance).toBe(40);
    expect(world.record.filter((entry) => entry.kind === "unpaid")).toMatchObject([{ agent: "place:bakery", party: "ida", sum: 30 }]);
    expect(replayAccounts(world.opening, world.record)).toEqual(world.accounts);
  });

  it("pays nothing from an empty till, and the record and the staff's wake say so", () => {
    const { world, pay, woken, lines } = town({ till: 0 });
    pay(1070);
    pay(1090);
    expect(bankEntries(world.record)).toEqual([]);
    expect(world.record.filter((entry) => entry.kind === "unpaid").map((entry) => entry["party"])).toEqual(["max", "ida"]);
    expect(world.accounts.get("place:bakery")?.balance).toBe(0);
    expect(woken).toContain("max: Bakery could not pay your wage of 30: its till is short");
    expect(world.wakeInput("max", { reach: [], posts: [], messages: 0 }).news.notes).toEqual(["Bakery could not pay your wage of 30: its till is short"]);
    expect(lines[0]).toBe("Max Weber is not paid a wage of 30 by Bakery: its till is short");
  });

  it("never sends staff shopping by card where they work, while a customer buys there", () => {
    const { world, where } = town();
    where["max"] = { place: "bakery", moving: false };
    world.settle(new Map());
    world.of("max").items = [{ id: "m", kind: "token", label: "debit card", count: 1 }];
    world.accounts.set("max", { balance: 100, owed: 0, limit: 0 });
    const spec = (id: string): AgentMindSpec => ({ id, name: id, body: "mechanical", rules: "deterministic", voice: false, home: "home" });
    expect(shopErrand(world, spec("max"), 0, "run-1", () => {})).toBeUndefined();
    expect(shopErrand(world, spec("ana"), 0, "run-1", () => {})).toBe("Done: buy bread by debit card. You now hold bread.");
  });

  it("runs no payroll and opens no till while Banking is not installed", () => {
    const { world, pay } = town({ packages: [] });
    pay(1070);
    pay(1090);
    expect(world.accounts.size).toBe(0);
    expect(world.record.filter((entry) => entry.kind === "bank" || entry.kind === "unpaid")).toEqual([]);
  });
});
