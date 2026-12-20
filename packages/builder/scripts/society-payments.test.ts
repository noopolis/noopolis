// Payments (`noopolis.payment.v1`, docs/banking.md) on the café pilot: a body on rules buys a flat white by card at
// Brewed's counter, and the world record carries the settled payment with a stable id, its time, place and amount and
// both sides' standing after it. No sale leaves no payment; a repeated tick pays once; a reset starts over; a replay
// of the record names the same payments and catches a tampered one.
import { describe, expect, it, vi } from "vitest";
import { openAccount, openingOf, paymentProblems, paymentsOf, paymentsSince, replayAccounts, runProblems, tillOf, type Item } from "@noopolis/model";
import type { AgentMindSpec, Whereabouts, WorldView } from "./society-bodies.ts";
import { bankErrand, shopErrand, useThing } from "./society-use.ts";
import { createWorld, worldPlace, type WorldEntry } from "./society-world.ts";
import { trackHoldings } from "./society-loadout.ts";
import { restoreWallets } from "./society-wallets.ts";
import { payroll } from "./society-wages.ts";

// The saved-run store, in memory: what a reload or a worker restart reads back.
const disk = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/simulation/live/index.ts", async (actual) => ({
  ...await actual<typeof import("../src/simulation/live/index.ts")>(),
  readHoldings: async (id: string) => structuredClone(disk.get(id)),
  saveHoldings: async (id: string, state: unknown) => { disk.set(id, structuredClone(state)); },
}));

const card = (label: string): Item => ({ id: label, kind: "token", label, count: 1 });

/** Brewed, a café whose counter takes cards, with Max behind it; Ana walks in with a debit card, Bo with nothing. */
function cafe(seed = "pilot", anaBalance = 50, arrive = true) {
  const where: Record<string, Whereabouts> = { ana: { place: "cafe", moving: false }, bo: { place: "cafe", moving: false }, max: { place: "cafe", moving: false } };
  const view: WorldView = { time: "08:15", minute: 495, tick: 42, places: [], where: (id) => where[id] ?? { moving: false } };
  const agents: AgentMindSpec[] = [
    { id: "ana", name: "Ana Lima", body: "mechanical", rules: "deterministic", voice: false, home: "home", bank: { balance: anaBalance, creditLimit: 100 }, items: [card("debit card"), card("credit card")] },
    { id: "bo", name: "Bo Smit", body: "mechanical", rules: "deterministic", voice: false, home: "home", bank: { balance: 0, creditLimit: 0 } },
    { id: "max", name: "Max Weber", body: "mechanical", rules: "deterministic", voice: false, home: "home", bank: { balance: 0, creditLimit: 0 } },
  ];
  const places = [
    worldPlace({ id: "cafe", name: "Brewed", kind: "shop", members: ["max"], bundles: [{ bundle: "room-with-rules" },
      { bundle: "counter-service", params: { menu: [{ item: "flat white", price: 4, use: "drink" }, { item: "cake", price: 6 }] } }] }, ["banking"]),
  ];
  const world = createWorld({ seed, agents, places, view, packages: ["banking"], wake: () => undefined });
  // A restored run settles after its money comes back, as the app does; `arrive` false leaves that to the test.
  if (arrive) world.settle(new Map([["ana", "street"], ["bo", "street"]]));
  const opening = new Map(world.accounts);
  const errand = (id: string, beat: number): void => { if (!bankErrand(world, spec(id), beat, seed, () => undefined)) shopErrand(world, spec(id), beat, seed, () => undefined); };
  const spec = (id: string): AgentMindSpec => {
    const found = agents.find((agent) => agent.id === id);
    if (!found) throw Error("No agent " + id);
    return found;
  };
  return { world, view, where, opening, errand };
}

/** The next frame, as the app takes it in: whoever the frames show somewhere new arrives there or leaves. */
const frame = (world: ReturnType<typeof cafe>["world"]): void => world.settle(new Map([...world.state].map(([id, agent]) => [id, agent.place])));
/** Ana finishes her flat white, so only the once-a-visit rule keeps her from buying another. */
const drink = (world: ReturnType<typeof cafe>["world"]): void => { world.of("ana").items = world.of("ana").items.filter((item) => item.label !== "flat white"); };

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

  it("writes a session boundary the moment the clock goes back, so a later tick still counts as the new session", () => {
    const { world, view, opening, errand } = cafe();
    world.clock(42);
    errand("ana", 1);
    // A jump into the past: the boundary is written before anything else happens, even if no entry follows for a while.
    Object.assign(view, { tick: 0, minute: 480, time: "08:00" });
    world.clock(0);
    expect(world.record.at(-1)).toMatchObject({ kind: "session", session: 1, from: 42, tick: 0 });
    Object.assign(view, { tick: 60, minute: 500, time: "08:20" });
    world.clock(60);
    world.settle(new Map([["ana", "street"]]));
    errand("ana", 3);
    const payments = paymentsOf(world.record);
    expect(payments.map((payment) => [payment.id, payment.session, payment.tick, payment.item])).toEqual([["pay-1", 0, 42, "flat white"], ["pay-2", 1, 60, "cake"]]);
    expect(paymentProblems(opening, world.record)).toEqual([]);
    expect(replayAccounts(opening, world.record)).toEqual(world.accounts);
    expect(paymentsSince(world.record, 0).payments).toEqual(payments);
  });

  it("pays no wage when the clock jumps back over payday, only when it moves forward over it", () => {
    const { world } = cafe();
    const place = world.places.get("cafe");
    if (!place) throw Error("no cafe");
    place.setup.wages = { sum: 60, hour: 7 };
    world.accounts.set(tillOf("cafe"), { ...openAccount(), balance: 500 });
    const crossed: string[] = [];
    const pay = payroll(world, (staff) => crossed.push(staff));
    pay(432, 50);
    pay(420, 0);
    expect(crossed).toEqual([]);
    pay(419, 1);
    pay(421, 2);
    expect(crossed).toEqual(place.setup.staff);
    expect(crossed.length).toBeGreaterThan(0);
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

  it("brings a saved run's opening, sessions and receipts back with its balances, and replays after a design edit", async () => {
    disk.clear();
    const first = cafe();
    const { save } = await restoreWallets("pilot", first.world, "run-1");
    first.world.clock(42);
    first.errand("ana", 1);
    Object.assign(first.view, { tick: 0, minute: 480, time: "08:00" });
    first.world.clock(0);
    save(trackHoldings(first.world, false), 42);
    // Reopened after Ana's opening balance was edited from 50 to 80 in the design.
    const again = cafe("pilot", 80, false);
    await restoreWallets("pilot", again.world, "run-2");
    expect(again.world.accounts.get(tillOf("cafe"))?.balance).toBe(4);
    expect(again.world.accounts.get("ana")?.balance).toBe(46);
    expect(openingOf(again.world.record)?.source).toBe("design");
    expect(openingOf(again.world.record)?.accounts.get("ana")?.balance).toBe(50);
    Object.assign(again.view, { tick: 5, minute: 481, time: "08:01" });
    again.world.clock(5);
    again.world.settle(new Map([["ana", "street"], ["bo", "street"]]));
    expect(again.world.record.filter((entry) => entry.kind === "session")).toHaveLength(1);
    again.world.of("ana").items = again.world.of("ana").items.filter((item) => item.label !== "flat white");
    again.world.settle(new Map([["ana", "street"]]));
    again.errand("ana", 2);
    expect(paymentsOf(again.world.record).map((payment) => [payment.id, payment.session, payment.sellerBalance])).toEqual([["pay-1", 0, 4], ["pay-2", 1, 8]]);
    expect(runProblems(again.world.record)).toEqual([]);
    expect(replayAccounts(openingOf(again.world.record)?.accounts ?? new Map(), again.world.record)).toEqual(again.world.accounts);
  });

  it("keeps an older save's genuine receipts verbatim before its legacy opening, and gives a holdings-only save none", async () => {
    disk.clear();
    const first = cafe();
    const { save } = await restoreWallets("pilot", first.world, "run-1");
    first.errand("ana", 1);
    save(trackHoldings(first.world, false), 42);
    const old = disk.get("pilot");
    if (!old || typeof old !== "object") throw Error("nothing saved");
    // The 2ddb4ee67 form: holdings, tills and the run's `bank` entries, no opening and no ledger.
    const receipts = first.world.record.filter((entry) => entry.kind === "bank");
    const before = paymentsOf(first.world.record);
    disk.set("pilot", { ...old, ledger: undefined, run: undefined, bank: receipts });
    const again = cafe();
    const { save: saveAgain } = await restoreWallets("pilot", again.world, "run-2");
    expect(again.world.accounts.get(tillOf("cafe"))?.balance).toBe(4);
    expect(paymentsOf(again.world.record)).toEqual(before);
    const opening = openingOf(again.world.record);
    expect([opening?.source, opening?.prior, opening?.accounts.get(tillOf("cafe"))?.balance]).toEqual(["legacy", "receipts", 4]);
    expect(runProblems(again.world.record)).toEqual([]);
    again.world.of("ana").items = again.world.of("ana").items.filter((item) => item.label !== "flat white");
    again.world.settle(new Map([["ana", "street"]]));
    again.errand("ana", 2);
    expect(paymentsOf(again.world.record).map((payment) => [payment.id, payment.sellerBalance])).toEqual([["pay-1", 4], ["pay-2", 8]]);
    expect(runProblems(again.world.record)).toEqual([]);
    saveAgain(trackHoldings(again.world, false), 43);
    // Nothing is migrated away: the older field stays as it was saved, and a second upgrade reads the same receipts.
    expect(disk.get("pilot")).toMatchObject({ bank: receipts });
    const third = cafe();
    await restoreWallets("pilot", third.world, "run-3");
    expect(paymentsOf(third.world.record)).toEqual(paymentsOf(again.world.record));
    expect(runProblems(third.world.record)).toEqual([]);
    // Holdings only (3e2ab6645): the balances are the opening, and no receipt is made up for them.
    disk.set("pilot", { ...old, ledger: undefined, run: undefined, bank: undefined });
    const bare = cafe();
    await restoreWallets("pilot", bare.world, "run-4");
    expect(paymentsOf(bare.world.record)).toEqual([]);
    expect([openingOf(bare.world.record)?.source, openingOf(bare.world.record)?.prior]).toEqual(["legacy", "holdings"]);
    expect(runProblems(bare.world.record)).toEqual([]);
  });

  it("keeps the run's logical id through reloads and exposes the session after a rewind with no sale", async () => {
    disk.clear();
    const first = cafe();
    const { run, save } = await restoreWallets("pilot", first.world, "run-1");
    first.world.clock(42);
    first.errand("ana", 1);
    save(trackHoldings(first.world, false), 42);
    Object.assign(first.view, { tick: 0, minute: 480, time: "08:00" });
    first.world.clock(0);
    expect(paymentsSince(first.world.record, 0)).toMatchObject({ session: 1, next: 1 });
    save(trackHoldings(first.world, false), 0);
    const again = cafe("pilot", 50, false);
    expect((await restoreWallets("pilot", again.world, "run-2")).run).toBe(run);
    // Pages count payments, so a cursor from before the reload still reads on in the shorter restored record.
    expect(paymentsSince(again.world.record, 1)).toMatchObject({ payments: [], from: 1, next: 1, session: 1 });
  });

  it("gives a b604a30aa save without an id one id for every paused reopen, and replays a legacy record once", async () => {
    disk.clear();
    const first = cafe();
    const { save } = await restoreWallets("pilot", first.world, "run-1");
    first.errand("ana", 1);
    save(trackHoldings(first.world, false), 42);
    const old = disk.get("pilot");
    if (!old || typeof old !== "object") throw Error("nothing saved");
    // The b604a30aa form: a ledger with its opening but no run id. Two paused reopens, nothing bought in between.
    disk.set("pilot", { ...old, run: undefined });
    const opened = [];
    for (const runId of ["run-2", "run-3"]) {
      const again = cafe("pilot", 50, false);
      const wallets = await restoreWallets("pilot", again.world, runId);
      wallets.save(trackHoldings(again.world, false), 42);
      await Promise.resolve();
      opened.push(wallets.run);
    }
    expect(opened).toEqual(["run-2", "run-2"]);
    // A 2ddb4ee67 save (receipts, no opening): the whole record replays to the restored balances, 7 counted once.
    disk.set("pilot", { ...old, ledger: undefined, run: undefined, bank: first.world.record.filter((entry) => entry.kind === "bank") });
    const legacy = cafe("pilot", 50, false);
    await restoreWallets("pilot", legacy.world, "run-4");
    const recorded = openingOf(legacy.world.record)?.accounts ?? new Map();
    expect(replayAccounts(recorded, legacy.world.record)).toEqual(legacy.world.accounts);
    // A fresh sale after the opening is replayed, and a tampered one is still caught.
    legacy.world.of("ana").items = legacy.world.of("ana").items.filter((item) => item.label !== "flat white");
    legacy.world.settle(new Map([["ana", "street"]]));
    legacy.errand("ana", 2);
    expect(replayAccounts(recorded, legacy.world.record)).toEqual(legacy.world.accounts);
    expect(runProblems(legacy.world.record)).toEqual([]);
    const tampered = legacy.world.record.map((entry) => (entry.payment === "pay-2" ? { ...entry, sellerBalance: 99 } : entry));
    expect(runProblems(tampered)).toEqual(["pay-2: till holds 8, payment says 99"]);
    const twice = [...legacy.world.record, ...legacy.world.record.filter((entry) => entry.payment === "pay-1")];
    expect(runProblems(twice)).toContain("payment pay-1 recorded twice");
  });

  it("goes on with an ongoing visit across reloads: paid once while inside, again only after leaving and coming back", async () => {
    // Uninterrupted: one sale a visit, however long she stays.
    const still = cafe();
    still.errand("ana", 1);
    drink(still.world);
    frame(still.world);
    still.errand("ana", 2);
    expect(paymentsOf(still.world.record).map((payment) => payment.id)).toEqual(["pay-1"]);
    // Reloaded before she buys: the visit she was on comes back unpaid, she pays once, then never again inside.
    disk.clear();
    const early = cafe();
    (await restoreWallets("pilot", early.world, "run-1")).save(trackHoldings(early.world, false), 41);
    const reopen = async (runId: string) => {
      const again = cafe("pilot", 50, false);
      const wallets = await restoreWallets("pilot", again.world, runId);
      frame(again.world);
      return { ...again, wallets };
    };
    const before = await reopen("run-2");
    before.errand("ana", 1);
    drink(before.world);
    before.errand("ana", 2);
    expect(paymentsOf(before.world.record).map((payment) => payment.id)).toEqual(["pay-1"]);
    before.wallets.save(trackHoldings(before.world, false), 42);
    // Reloaded after she paid, twice over: still inside, still paid; the till, ids and replay agree.
    for (const runId of ["run-3", "run-4"]) {
      const after = await reopen(runId);
      drink(after.world);
      after.errand("ana", 3);
      expect(paymentsOf(after.world.record).map((payment) => payment.id)).toEqual(["pay-1"]);
      expect(after.world.accounts.get(tillOf("cafe"))?.balance).toBe(4);
      // Her arrival comes back once, before her sale, as it happened; the frame after the reload adds none.
      expect(after.world.record.filter((entry) => entry.kind === "arrive" || entry.kind === "bank").map((entry) => entry.kind + " " + entry["agent"])).toEqual(["arrive ana", "arrive bo", "arrive max", "bank ana"]);
      expect(after.world.record.filter((entry) => entry.kind === "session")).toEqual([]);
      after.wallets.save(trackHoldings(after.world, false), 43);
    }
    // She really leaves and comes back: a new visit, a new sale numbered on, and the record still replays.
    const back = await reopen("run-5");
    drink(back.world);
    back.where["ana"] = { moving: true };
    frame(back.world);
    back.where["ana"] = { place: "cafe", moving: false };
    frame(back.world);
    back.errand("ana", 4);
    expect(paymentsOf(back.world.record).map((payment) => [payment.id, payment.sellerBalance])).toEqual([["pay-1", 4], ["pay-2", 8]]);
    expect(runProblems(back.world.record)).toEqual([]);
    expect(replayAccounts(openingOf(back.world.record)?.accounts ?? new Map(), back.world.record)).toEqual(back.world.accounts);
    // A save from before visits were kept, and a reset: no visit comes back, so she arrives as before.
    back.wallets.save(trackHoldings(back.world, false), 44);
    const saved = disk.get("pilot");
    if (!saved || typeof saved !== "object") throw Error("nothing saved");
    disk.set("pilot", { ...saved, visits: undefined });
    const old = await reopen("run-6");
    expect(old.world.record.slice(-3).map((entry) => entry.kind + " " + entry["agent"])).toEqual(["arrive ana", "arrive bo", "arrive max"]);
    expect(runProblems(old.world.record)).toEqual([]);
    disk.set("pilot", { agents: new Map(), tills: new Map() });
    const reset = await reopen("run-7");
    expect(paymentsOf(reset.world.record)).toEqual([]);
    reset.errand("ana", 1);
    expect(paymentsOf(reset.world.record).map((payment) => [payment.id, payment.sellerBalance])).toEqual([["pay-1", 4]]);
  });

  it("starts from the design when the saved run was discarded by a reset", async () => {
    disk.clear();
    const first = cafe();
    const { save } = await restoreWallets("pilot", first.world, "run-1");
    first.errand("ana", 1);
    save(trackHoldings(first.world, false), 42);
    disk.set("pilot", { agents: new Map(), tills: new Map() });
    const fresh = cafe(), again = cafe();
    await restoreWallets(undefined, fresh.world, "run-3");
    await restoreWallets("pilot", again.world, "run-2");
    expect(again.world.accounts).toEqual(fresh.world.accounts);
    expect(again.world.record).toEqual(fresh.world.record);
    expect(openingOf(again.world.record)?.source).toBe("design");
  });
});
