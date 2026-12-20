// Payments (`noopolis.payment.v1`, docs/banking.md) on the café pilot: a body on rules buys a flat white by card at
// Brewed's counter, and the world record carries the settled payment with a stable id, its time, place and amount and
// both sides' standing after it. No sale leaves no payment; a repeated tick pays once; a reset starts over; a replay
// of the record names the same payments and catches a tampered one.
import { describe, expect, it, vi } from "vitest";
import { openAccount, paymentProblems, paymentsOf, paymentsSince, replayAccounts, tillOf, type Item } from "@noopolis/model";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { bankErrand, shopErrand, useThing } from "./society-use.ts";
import { createWorld, worldPlace, type WorldEntry } from "./society-world.ts";
import { trackHoldings } from "./society-loadout.ts";
import { restoreWallets } from "./society-wallets.ts";

// The saved-run store, in memory: what a reload or a worker restart reads back.
const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/simulation/live/index.ts", async (actual) => ({
  ...await actual<typeof import("../src/simulation/live/index.ts")>(),
  readHoldings: async (id: string) => structuredClone(disk.get(id)),
  saveHoldings: async (id: string, state: unknown) => { disk.set(id, structuredClone(state)); },
}));

const card = (label: string): Item => ({ id: label, kind: "token", label, count: 1 });

/** Brewed, a café whose counter takes cards, with Max behind it; Ana walks in with a debit card, Bo with nothing. */
function cafe(seed = "pilot") {
  const where: Record<string, Whereabouts> = { ana: { place: "cafe", moving: false }, bo: { place: "cafe", moving: false }, max: { place: "cafe", moving: false } };
  const view: WorldView = { time: "08:15", minute: 495, tick: 42, places: [], where: (id) => where[id] ?? { moving: false } };
  const agents: AgentMindSpec[] = [
    { id: "ana", name: "Ana Lima", body: "mechanical", rules: "deterministic", voice: false, home: "home", bank: { balance: 50, creditLimit: 100 }, items: [card("debit card"), card("credit card")] },
    { id: "bo", name: "Bo Smit", body: "mechanical", rules: "deterministic", voice: false, home: "home", bank: { balance: 0, creditLimit: 0 } },
    { id: "max", name: "Max Weber", body: "mechanical", rules: "deterministic", voice: false, home: "home", bank: { balance: 0, creditLimit: 0 } },
  ];
  const places = [
    worldPlace({ id: "cafe", name: "Brewed", kind: "shop", members: ["max"], bundles: [{ bundle: "room-with-rules" },
      { bundle: "counter-service", params: { menu: [{ item: "flat white", price: 4, use: "drink" }, { item: "cake", price: 6 }] } }] }, ["banking"]),
  ];
  const world = createWorld({ seed, agents, places, view, packages: ["banking"], wake: () => undefined });
  world.settle(new Map([["ana", "street"], ["bo", "street"]]));
  const opening = new Map(world.accounts);
  const errand = (id: string, beat: number): void => { if (!bankErrand(world, spec(id), beat, seed, () => undefined)) shopErrand(world, spec(id), beat, seed, () => undefined); };
  const spec = (id: string): AgentMindSpec => {
    const found = agents.find((agent) => agent.id === id);
    if (!found) throw Error("No agent " + id);
    return found;
  };
  return { world, view, opening, errand };
}

describe("payments in the world record", () => {
  it("records the café pilot's card sale as one settled payment with matching buyer and till accounting", () => {
    const { world, opening, errand } = cafe();
    errand("ana", 1);
    const payments = paymentsOf(world.record);
    expect(payments).toEqual([{
      id: "pay-1", session: 0, tick: 42, minute: 495, time: "08:15", place: "cafe", buyer: "ana", seller: tillOf("cafe"),
      amount: 4, method: "debit", item: "flat white", sellerBalance: 4, buyerBalance: 46, buyerOwed: undefined,
    }]);
    expect(world.accounts.get("ana")?.balance).toBe(46);
    expect(world.accounts.get(tillOf("cafe"))?.balance).toBe(4);
    expect(paymentProblems(opening, world.record)).toEqual([]);
    expect(replayAccounts(opening, world.record)).toEqual(world.accounts);
  });

  it("records no payment where nothing sold: no card or cash, a refused card, arrivals and staff", () => {
    const { world, errand } = cafe();
    errand("bo", 1);
    errand("max", 1);
    world.accounts.set("ana", { ...openAccount(), balance: 2 });
    world.of("ana").spot = "counter";
    expect(useThing(world, "ana", "card reader", "pay for flat white by debit card", () => undefined)).toBe("Your account holds only 2.");
    expect(world.record.some((entry) => entry.kind === "arrive")).toBe(true);
    expect(paymentsOf(world.record)).toEqual([]);
    expect(world.accounts.get(tillOf("cafe"))).toBeUndefined();
  });

  it("pays once when the same tick comes round again, and numbers two sales in one tick apart", () => {
    const { world, opening, errand } = cafe();
    errand("ana", 1);
    errand("ana", 1);
    errand("ana", 2);
    expect(paymentsOf(world.record).map((payment) => payment.id)).toEqual(["pay-1"]);
    world.of("ana").spot = "counter";
    expect(useThing(world, "ana", "card reader", "pay for cake by credit card", () => undefined)).toBe("Done: pay for cake by credit card.");
    const [first, second] = paymentsOf(world.record);
    expect([first?.id, second?.id]).toEqual(["pay-1", "pay-2"]);
    expect(second).toMatchObject({ method: "credit", amount: 6, sellerBalance: 10, buyerBalance: 46, buyerOwed: 6 });
    expect(paymentProblems(opening, world.record)).toEqual([]);
  });

  it("keeps ids apart when the session is reset and the clock comes back to the same tick", () => {
    const { world, view, opening, errand } = cafe();
    errand("ana", 1);
    // A session reset sends the clock back; Ana arrives again at tick 42 and, holding her coffee, buys the cake.
    Object.assign(view, { tick: 0, minute: 480, time: "08:00" });
    world.settle(new Map([["ana", "cafe"]]));
    Object.assign(view, { tick: 42, minute: 495, time: "08:15" });
    world.settle(new Map([["ana", "street"]]));
    errand("ana", 3);
    const payments = paymentsOf(world.record);
    expect(payments.map((payment) => [payment.id, payment.session, payment.tick, payment.item])).toEqual([["pay-1", 0, 42, "flat white"], ["pay-2", 1, 42, "cake"]]);
    expect(paymentProblems(opening, world.record)).toEqual([]);
    expect(replayAccounts(opening, world.record)).toEqual(world.accounts);
    expect(paymentsSince(world.record, 0).payments).toEqual(payments);
  });

  it("starts a new run over and names the same payments when it is played again", () => {
    const first = cafe();
    first.errand("ana", 1);
    const page = paymentsSince(first.world.record, 0);
    expect(page.payments.map((payment) => payment.id)).toEqual(["pay-1"]);
    expect(paymentsSince(first.world.record, page.next).payments).toEqual([]);
    const again = cafe();
    expect(paymentsSince(again.world.record, page.next)).toMatchObject({ from: 0, payments: [] });
    again.errand("ana", 1);
    expect(paymentsOf(again.world.record)).toEqual(paymentsOf(first.world.record));
  });

  it("replays the record and catches a payment that was tampered with or written twice", () => {
    const { world, opening, errand } = cafe();
    errand("ana", 1);
    const sale = world.record.find((entry) => entry.kind === "bank");
    expect(sale).toBeDefined();
    const tampered: WorldEntry[] = world.record.map((entry) => (entry === sale ? { ...entry, sellerBalance: 40 } : entry));
    expect(paymentProblems(opening, tampered)).toEqual(["pay-1: till holds 4, payment says 40"]);
    const twice: WorldEntry[] = [...world.record, ...(sale ? [sale] : [])];
    expect(paymentProblems(opening, twice)).toContain("payment pay-1 recorded twice");
  });

  it("brings a saved run's receipts back with its balances, so a restart stays coherent and ids follow on", async () => {
    const first = cafe();
    const save = await restoreWallets("pilot", first.world);
    first.errand("ana", 1);
    save(trackHoldings(first.world, false), 42);
    const again = cafe();
    const designOpening = new Map(again.world.accounts);
    await restoreWallets("pilot", again.world);
    expect(again.world.accounts.get(tillOf("cafe"))?.balance).toBe(4);
    expect(paymentsOf(again.world.record)).toEqual(paymentsOf(first.world.record));
    again.world.accounts.set("bo", { ...openAccount(), balance: 50 });
    again.world.of("bo").items = [card("debit card")];
    again.errand("bo", 2);
    expect(paymentsOf(again.world.record).map((payment) => [payment.id, payment.buyer, payment.sellerBalance])).toEqual([["pay-1", "ana", 4], ["pay-2", "bo", 8]]);
    expect(paymentProblems(new Map([...designOpening, ["bo", { ...openAccount(), balance: 50 }]]), again.world.record)).toEqual([]);
  });
});
