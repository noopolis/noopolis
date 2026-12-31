import { describe, expect, it } from "vitest";
import { replayAccounts, type Item } from "@noopolis/model";
import { actionFormat } from "./society-action-format.ts";
import type { ChatTool } from "./chat-adapter.ts";
import type { AgentMindSpec, MindRules, Whereabouts, WorldView } from "./society-bodies.ts";
import { bankErrand, shopErrand, useThing } from "./society-use.ts";
import { createWorld, worldPlace } from "./society-world.ts";

const card = (label: string): Item => ({ id: label, kind: "token", label, count: 1 });
const phone: Item = { id: "p", kind: "tool", label: "phone", count: 1, bundles: [{ bundle: "network-access" }] };

/** A bank lobby with a cash machine, a cafe whose counter takes cards with Max behind it, a ticket machine at the
 * station, and Ana with cards and a phone. */
function town(options: { packages?: string[]; rules?: MindRules; cash?: number; balance?: number; crew?: boolean; payment?: string; others?: string[] } = {}) {
  const packages = options.packages ?? ["banking"];
  const where: Record<string, Whereabouts> = { ana: { place: "lobby", moving: false }, max: { place: "cafe", moving: false } };
  const bank = { balance: options.balance ?? 50, creditLimit: 100 };
  const view: WorldView = { time: "10:00", minute: 600, places: [], where: (id) => where[id] ?? { moving: false } };
  const agents: AgentMindSpec[] = [
    { id: "ana", name: "Ana Lima", body: "mechanical", rules: options.rules ?? "deterministic", voice: false, home: "home", bank,
      items: [{ id: "c", kind: "money", label: "cash", count: options.cash ?? 2 }, card("debit card"), card("credit card"), phone] },
    { id: "max", name: "Max Weber", body: options.crew ? "mechanical" : "llm", rules: "deterministic", voice: false, home: "home", bank: { balance: 0, creditLimit: 0 } },
    ...(options.others ?? []).map((id): AgentMindSpec => ({ id, name: id, body: "llm", rules: "deterministic",
      voice: false, home: "home", bank: { balance: 0, creditLimit: 0 } })),
    ...(options.crew ? [{ id: "crema", name: "Crema-12", body: "mechanical" as const, rules: "deterministic" as const, voice: false, home: "cafe", stationary: true }] : []),
  ];
  if (options.crew) where["crema"] = { place: "cafe", moving: false };
  const places = [
    worldPlace({ id: "lobby", name: "Bank lobby", kind: "work", bundles: [{ bundle: "room-with-rules" }, { bundle: "cash-machine", params: { limit: 40 } }] }, packages),
    worldPlace({ id: "cafe", name: "Brewed", kind: "shop", members: options.crew ? ["crema", "max"] : ["max"], bundles: [{ bundle: "room-with-rules" }, { bundle: "counter-service", params: { menu: [{ item: "flat white", price: 4, use: "drink" }, { item: "cake", price: 90 }], ...(options.payment && { payment: options.payment }) } }] }, packages),
    worldPlace({ id: "station", name: "Station", kind: "work", bundles: [{ bundle: "open-space" }, { bundle: "machine", params: { menu: [{ item: "ticket", price: 3 }, { item: "map", price: 2 }] } }] }, packages),
  ];
  const woken: string[] = [], log: string[] = [];
  const world = createWorld({ seed: "run-1", agents, places, view, packages, wake: (id, why) => woken.push(id + ": " + why) });
  world.settle(new Map());
  const use = (thing: string, said: string): string => useThing(world, "ana", thing, said, (id, text) => log.push(id + " " + text));
  const cash = (): number => world.of("ana").items.find((item) => item.label === "cash")?.count ?? 0;
  return { world, where, use, cash, woken, log };
}

describe("banking in a run", () => {
  it("withdraws and deposits at the cash machine with a debit card shown, within the balance and the machine's cap", () => {
    const { world, use, cash } = town();
    expect(use("cash machine", "withdraw 20")).toBe("Done: withdraw 20. You hold cash 22.");
    expect(world.accounts.get("ana")?.balance).toBe(30);
    expect(use("cash machine", "withdraw 45")).toBe("At most 40 at a time.");
    expect(use("cash machine", "withdraw 35")).toBe("Your account holds only 30.");
    expect(use("cash machine", "deposit 10")).toBe("Done: deposit 10. You hold cash 12.");
    expect(use("cash machine", "check balance")).toBe("Your account holds 40. Your credit card owes 0 of its 100 limit.");
    expect(use("cash machine", "withdraw")).toMatch(/^The cash machine can: withdraw \{amount\}/);
    world.of("ana").items = world.of("ana").items.filter((item) => item.label !== "debit card");
    expect(use("cash machine", "withdraw 5")).toBe("Show a debit card to use the cash machine.");
    expect(cash()).toBe(12);
  });

  it("pays by card at a counter, into its till, and tells the staff in their wake", () => {
    const { world, where, use, woken } = town();
    where["ana"] = { place: "cafe", moving: false };
    world.settle(new Map([["ana", "lobby"]]));
    world.of("ana").spot = "counter";
    expect(use("card reader", "pay for flat white by debit card")).toBe("Done: pay for flat white by debit card.");
    expect(use("card reader", "pay for cake by credit card")).toBe("Done: pay for cake by credit card.");
    expect(use("card reader", "pay for cake by credit card")).toBe("Your credit card has 10 left to spend.");
    expect(world.accounts.get("ana")).toEqual({ balance: 46, owed: 90, limit: 100 });
    expect(world.accounts.get("place:cafe")?.balance).toBe(94);
    expect(woken).toContain("max: Ana Lima paid 4 by card");
    expect(world.wakeInput("max", { reach: [], posts: [], messages: 0 }).news.notes).toEqual(["Ana Lima paid 4 by card", "Ana Lima paid 90 by card"]);
  });

  it("buys at a counter by card in one action: the item comes and the money moves to the till", () => {
    const { world, where, use } = town();
    where["ana"] = { place: "station", moving: false };
    world.settle(new Map([["ana", "lobby"]]));
    expect(use("ticket machine", "buy ticket by debit card")).toBe("Done: buy ticket by debit card. You now hold ticket.");
    expect(use("ticket machine", "buy map by credit card")).toBe("Done: buy map by credit card. You now hold map.");
    expect(world.of("ana").items.map((item) => item.label)).toEqual(expect.arrayContaining(["ticket", "map"]));
    expect(world.accounts.get("ana")).toEqual({ balance: 47, owed: 2, limit: 100 });
    expect(world.accounts.get("place:station")?.balance).toBe(5);
    expect(replayAccounts(world.opening, world.record)).toEqual(world.accounts);
  });

  it("refuses a card sale without funds or without the card, and hands nothing over", () => {
    const { world, where, use } = town({ balance: 2 });
    where["ana"] = { place: "station", moving: false };
    world.settle(new Map([["ana", "lobby"]]));
    expect(use("ticket machine", "buy ticket by debit card")).toBe("Your account holds only 2.");
    world.of("ana").items = world.of("ana").items.filter((item) => item.label !== "credit card");
    expect(use("ticket machine", "buy ticket by credit card")).toBe("You have no credit card.");
    expect(world.of("ana").items.some((item) => item.label === "ticket")).toBe(false);
    expect(world.accounts.get("place:station")).toBeUndefined();
  });

  it("sells only for cash at a counter while Banking is not installed", () => {
    const { world, where, use } = town({ packages: [], cash: 5 });
    where["ana"] = { place: "station", moving: false };
    world.settle(new Map([["ana", "lobby"]]));
    expect(use("ticket machine", "buy ticket by debit card")).toBe("The ticket machine can: buy ticket, buy map.");
    expect(use("ticket machine", "buy ticket")).toBe("You now hold ticket.");
    expect(world.wakeInput("ana", { reach: [], posts: [], messages: 0 }).things).toEqual(["ticket machine: buy ticket (cash 3) or buy map (cash 2)"]);
  });

  it("sends mechanical bodies shopping by card once a visit: fixed rules buy the first item they lack, seeded rules replay their draw", () => {
    const at = (rules: MindRules) => {
      const run = town({ rules });
      run.where["ana"] = { place: "station", moving: false };
      run.world.settle(new Map([["ana", "lobby"]]));
      return run;
    };
    const spec = (rules: MindRules) => ({ id: "ana", name: "Ana Lima", body: "mechanical" as const, rules, voice: false, home: "home" });
    const fixed = at("deterministic");
    expect(shopErrand(fixed.world, spec("deterministic"), 0, "run-1", () => {})).toBe("Done: buy ticket by debit card. You now hold ticket.");
    // Once a visit: the map waits for the next time it comes in.
    expect(shopErrand(fixed.world, spec("deterministic"), 1, "run-1", () => {})).toBeUndefined();
    fixed.where["ana"] = { place: "lobby", moving: false };
    fixed.world.settle(new Map([["ana", "station"]]));
    fixed.where["ana"] = { place: "station", moving: false };
    fixed.world.settle(new Map([["ana", "lobby"]]));
    expect(shopErrand(fixed.world, spec("deterministic"), 2, "run-1", () => {})).toBe("Done: buy map by debit card. You now hold map.");
    expect(shopErrand(fixed.world, spec("deterministic"), 3, "run-1", () => {})).toBeUndefined();
    const draw = (seed: string): unknown => {
      const run = at("stochastic");
      shopErrand(run.world, spec("stochastic"), 3, seed, () => {});
      return run.world.record.filter((entry) => entry.kind === "bank").map((entry) => [entry["from"], entry["sum"]]);
    };
    expect(draw("seed-a")).toEqual(draw("seed-a"));
    expect(draw("seed-a")).toHaveLength(1);
    expect(shopErrand(town({ packages: [] }).world, spec("deterministic"), 0, "run-1", () => {})).toBeUndefined();
  });

  it("sends a body on rules to the counter to pay by card, once a visit, and the counter serves it when no model body makes the order", () => {
    const run = town();
    // The live world may put a guest in a room of the place: the café's common room is the café.
    run.where["ana"] = { place: "cafe/common", moving: false };
    run.world.settle(new Map([["ana", "lobby"]]));
    const spec = { id: "ana", name: "Ana Lima", body: "mechanical" as const, rules: "deterministic" as const, voice: false, home: "home" };
    const lines: string[] = [];
    // Max, a model body behind the counter, makes orders himself: a body on rules does not buy there.
    expect(shopErrand(run.world, spec, 0, "run-1", () => {})).toBeUndefined();
    run.where["max"] = { place: "home", moving: false };
    expect(shopErrand(run.world, spec, 1, "run-1", (id, text) => lines.push(run.world.nameOf(id) + " " + text))).toBe("Done: pay for flat white by debit card. You now hold flat white.");
    expect(lines).toEqual(["Ana Lima pays 4 by debit card for the flat white at Brewed (till 4)", "Ana Lima is handed the flat white at the counter"]);
    expect(run.world.of("ana").spot).toBe("counter");
    expect([run.world.accounts.get("ana")?.balance, run.world.accounts.get("place:cafe")?.balance]).toEqual([46, 4]);
    expect(shopErrand(run.world, spec, 2, "run-1", () => {})).toBeUndefined();
    expect(run.world.of("ana").items.filter((item) => item.label === "flat white")).toHaveLength(1);
    expect(replayAccounts(run.world.opening, run.world.record)).toEqual(run.world.accounts);
  });

  it("names who made and who brought what a café of bodies on rules serves: the maker at the counter, the runner at the table", () => {
    const run = town({ crew: true });
    run.where["ana"] = { place: "cafe", moving: false };
    run.world.settle(new Map([["ana", "lobby"]]));
    const spec = { id: "ana", name: "Ana Lima", body: "mechanical" as const, rules: "deterministic" as const, voice: false, home: "home" };
    const lines: string[] = [];
    expect(shopErrand(run.world, spec, 0, "run-1", (id, text) => lines.push(run.world.nameOf(id) + " " + text))).toBe("Done: pay for flat white by debit card. You now hold flat white.");
    expect(lines.slice(1)).toEqual(["Crema-12 makes the flat white for Ana Lima at the counter", "Max Weber brings Ana Lima the flat white",
      "Ana Lima is brought the flat white by Max Weber"]);
    expect(run.world.record.at(-1)).toMatchObject({ kind: "served", madeBy: "crema", servedBy: "max" });
    expect(run.world.of("crema").spot).toBe("counter");
  });

  it("pays in cash where the counter takes cash, into the till, and buys nothing without enough cash", () => {
    const sale = (cash: number) => {
      const run = town({ payment: "cash", cash });
      run.where["ana"] = { place: "cafe", moving: false };
      run.where["max"] = { place: "home", moving: false };
      run.world.settle(new Map([["ana", "lobby"]]));
      const lines: string[] = [];
      const spec = { id: "ana", name: "Ana Lima", body: "mechanical" as const, rules: "deterministic" as const, voice: false, home: "home" };
      return { run, told: shopErrand(run.world, spec, 0, "run-1", (id, text) => lines.push(run.world.nameOf(id) + " " + text)), lines };
    };
    const paid = sale(10);
    expect(paid.told).toBe("Done: pay for flat white in cash. You hold cash 6. You now hold flat white.");
    expect(paid.lines[0]).toBe("Ana Lima pays 4 in cash for the flat white at Brewed (till 4)");
    expect([paid.run.cash(), paid.run.world.accounts.get("ana")?.balance, paid.run.world.accounts.get("place:cafe")?.balance]).toEqual([6, 50, 4]);
    expect(replayAccounts(paid.run.world.opening, paid.run.world.record)).toEqual(paid.run.world.accounts);
    expect(sale(2).told).toBeUndefined();
  });

  it("keeps the same read-only options after a lookup, even on a device that can send money", () => {
    const { world, use } = town();
    const options = (thing: string) => world.targets("ana").dependent?.["use.action"]?.options[thing];
    world.log("wake", { agent: "ana" });
    const phone = options("phone");
    expect(phone).toContain("check balance");
    expect(phone).toContain("transfer 20 to @max");
    for (let times = 0; times < 3; times++) {
      expect(use("phone", "check balance")).toContain("holds 50");
      expect(options("phone")).toEqual(phone);
      expect(options("cash machine")).toContain("check balance");
    }
    expect(world.record.some(e => e.kind === "bank")).toBe(false);
    expect(use("phone", "transfer 20 to @max")).toContain("Done");
    expect(options("phone")).not.toContain("transfer 20 to @max");
    expect(use("phone", "check balance")).toContain("holds 30");
    expect(options("phone")).toContain("check balance");
    expect(world.accounts.get("max")?.balance).toBe(20);
  });

  it("keeps the whole address book reachable by phone, including the final recipient in either order", () => {
    const others = Array.from({ length: 11 }, (_, i) => "resident" + i);
    const tools: ChatTool[] = ["say", "wait", "use"].map(name => {
      const fields = name === "say" ? ["text"] : name === "use" ? ["thing", "action"] : [];
      return { type: "function", function: { name, description: name, parameters: { required: fields,
        properties: Object.fromEntries(fields.map(k => [k, { type: "string" }])) } } };
    });
    for (const order of [others, others.slice().reverse()]) {
      const { world, use } = town({ balance: 200, others: order });
      const options = () => world.targets("ana").dependent?.["use.action"]?.options["phone"] ?? [];
      const accepted = (action: string) => actionFormat({ seed: "book", targets: () => world.targets("ana") },
        tools, [{ role: "user", content: "Here." }], 1)?.parse(JSON.stringify({ name: "use", arguments: { thing: "phone", action } })).calls.length;
      const contacts = world.targets("ana").fields["say.to"] ?? [];
      expect(contacts).toHaveLength(12);
      const menu = options();
      for (const contact of contacts) expect(menu).toContain("transfer 10 to " + contact);
      const target = order.at(-1) ?? "";
      const choice = "transfer 10 to @" + target;
      expect(accepted("transfer 10 to @ana")).toBe(0);
      expect(accepted("transfer 10 to @unknown")).toBe(0);
      world.log("wake", { agent: "ana" });
      expect(accepted(choice)).toBe(1);
      expect(use("phone", choice)).toContain("Done:");
      expect(world.accounts.get(target)?.balance).toBe(10);
      expect(accepted(choice)).toBe(0);
      expect(options()).toEqual(menu.filter(e => e !== choice));
      expect(replayAccounts(world.opening, world.record)).toEqual(world.accounts);
    }
  });

  it("posts a given transfer only once in one decision, including retries under a different name", () => {
    const { world, use, woken } = town({ balance: 200 });
    const menu = () => world.targets("ana").dependent?.["use.action"]?.options["phone"];
    world.log("wake", { agent: "ana" });
    expect(use("phone", "transfer 50 to @max")).toBe("Done: transfer 50 to Max Weber.");
    expect(menu()).not.toContain("transfer 50 to @max");
    expect(menu()).toContain("transfer 20 to @max");
    expect(use("phone", "check balance")).toContain("holds 150");
    world.log("wake", { agent: "max" });
    expect(use("phone", "transfer 50 to Max Weber")).toContain("already sent");
    expect(world.accounts.get("max")?.balance).toBe(50);
    expect(world.record.filter(e => e.kind === "bank")).toHaveLength(1);
    expect(woken.filter(note => note.includes("sent you"))).toHaveLength(1);
    expect(use("phone", "transfer 20 to @max")).toContain("Done:");
    expect(use("phone", "transfer 50 to @max")).toContain("already sent");
    world.log("decided", { agent: "ana" });
    world.log("wake", { agent: "ana" });
    expect(menu()).toContain("transfer 50 to @max");
    expect(use("phone", "transfer 50 to @max")).toContain("Done:");
    expect(world.accounts.get("max")?.balance).toBe(120);
    expect(world.accounts.get("ana")?.balance).toBe(80);
    expect(replayAccounts(world.opening, world.record)).toEqual(world.accounts);
  });

  it("banks by phone anywhere: balance, a transfer to a person and paying off the card", () => {
    const { world, where, use, woken } = town();
    where["ana"] = { moving: true, to: "cafe" };
    expect(world.wakeInput("ana", { reach: [], posts: [], messages: 0 }).holding).toContain("phone (check balance or transfer {amount} to {person} or pay off card {amount})");
    expect(world.targets("ana").dependent?.["use.action"]?.options["phone"]).toContain("transfer 20 to @max");
    expect(use("phone", "transfer 15 to @max")).toBe("Done: transfer 15 to Max Weber.");
    expect(use("phone", "transfer 15 to @nobody")).toBe("Nobody called @nobody to pay in this city.");
    expect(world.accounts.get("max")?.balance).toBe(15);
    expect(woken).toContain("max: Ana Lima sent you 15");
    expect(use("phone", "pay off card 5")).toBe("You owe only 0 on your credit card.");
    expect(use("phone", "check balance")).toBe("Your account holds 35. Your credit card owes 0 of its 100 limit.");
  });

  it("runs none of it while Banking is not installed: no machine, no reader, a plain phone, no account", () => {
    const { world, use } = town({ packages: [] });
    expect(world.accounts.size).toBe(0);
    expect(use("cash machine", "withdraw 20")).toBe("There is no cash machine here.");
    expect(world.wakeInput("ana", { reach: [], posts: [], messages: 0 }).holding).toContain("phone");
  });

  it("sends mechanical bodies to the machine when low on cash: fixed rules take 20, seeded rules replay their draw", () => {
    const fixed = town();
    expect(bankErrand(fixed.world, { id: "ana", name: "Ana Lima", body: "mechanical", rules: "deterministic", voice: false, home: "home" }, 0, "run-1", () => {})).toBe("Done: withdraw 20. You hold cash 22.");
    expect(bankErrand(fixed.world, { id: "ana", name: "Ana Lima", body: "mechanical", rules: "deterministic", voice: false, home: "home" }, 1, "run-1", () => {})).toBeUndefined();
    const draw = (seed: string): number | undefined => {
      const run = town({ rules: "stochastic" });
      bankErrand(run.world, { id: "ana", name: "Ana Lima", body: "mechanical", rules: "stochastic", voice: false, home: "home" }, 3, seed, () => {});
      return run.world.record.find((entry) => entry.kind === "bank")?.["sum"] as number | undefined;
    };
    expect(draw("seed-a")).toBe(draw("seed-a"));
    expect([5, 10, 20, 50]).toContain(draw("seed-a"));
  });

  it("replays every account from the world record", () => {
    const { world, where, use } = town();
    use("cash machine", "withdraw 20");
    where["ana"] = { place: "cafe", moving: false };
    world.settle(new Map([["ana", "lobby"]]));
    world.of("ana").spot = "counter";
    use("card reader", "pay for flat white by credit card");
    use("phone", "transfer 10 to @max");
    expect(replayAccounts(world.opening, world.record)).toEqual(world.accounts);
  });
});
