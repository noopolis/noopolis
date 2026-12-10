import { describe, expect, it } from "vitest";
import { placeSetup } from "./place-setup.ts";
import { thingEntry, wakeParts } from "./wake.ts";

describe("banking bundles", () => {
  it("resolve to actions that move money, keep the sum for the agent and cap it by the param", () => {
    const [machine] = placeSetup([{ bundle: "cash-machine", params: { machine: "ATM", limit: 100 } }]).things;
    expect(machine?.label).toBe("ATM");
    expect(machine?.actions).toEqual([
      { name: "withdraw {amount}", who: "anyone", takes: 0, needs: [], shows: [{ label: "debit card", count: 1 }], moves: { from: "account", to: "cash", sum: "amount", max: 100 } },
      { name: "deposit {amount}", who: "anyone", takes: 0, needs: [], shows: [{ label: "debit card", count: 1 }], moves: { from: "cash", to: "account", sum: "amount" } },
      { name: "check balance", who: "anyone", takes: 0, needs: [], shows: [{ label: "debit card", count: 1 }], tells: "balance" },
    ]);
  });

  it("let a counter sell by card into its till, with the item in the same action, only while Banking is installed", () => {
    const machine = (packages: string[]) => placeSetup([{ bundle: "open-space" }, { bundle: "machine", params: { menu: [{ item: "ticket", price: 3 }] } }], { packages }).things[0];
    expect(machine(["banking"])?.actions.map((action) => [action.name, action.needs, action.moves, action.gives?.label])).toEqual([
      ["buy ticket", [{ label: "cash", count: 3 }], undefined, "ticket"],
      ["buy ticket by debit card", [], { from: "debit", to: "place", sum: 3 }, "ticket"],
      ["buy ticket by credit card", [], { from: "credit", to: "place", sum: 3 }, "ticket"],
    ]);
    expect(machine([])?.actions.map((action) => action.name)).toEqual(["buy ticket"]);
    expect(thingEntry(machine(["banking"]) ?? { id: "", label: "", actions: [] }, false)).toBe(
      "ticket machine: buy ticket (cash 3) or buy ticket by debit card (pays 3) or buy ticket by credit card (pays 3)");
    const cafe = (packages: string[]) => placeSetup([{ bundle: "room-with-rules" }, { bundle: "counter-service", params: { menu: [{ item: "flat white", price: 4 }] } }], { packages });
    expect(cafe(["banking"]).things.find((thing) => thing.label === "card reader")?.actions.map((action) => [action.name, action.moves?.sum, action.gives])).toEqual([
      ["pay for flat white by debit card", 4, undefined], ["pay for flat white by credit card", 4, undefined],
    ]);
    expect(cafe([]).things.map((thing) => thing.label)).toEqual(["espresso machine"]);
  });

  it("give a place with payroll a till, a daily wage and its people as staff", () => {
    const setup = placeSetup([{ bundle: "room-with-rules" }, { bundle: "payroll", params: { till: 80, wage: 30, payday: 17 } }], { members: ["max", "ida"], packages: ["banking"] });
    expect([setup.till, setup.wages, setup.staff]).toEqual([80, { sum: 30, hour: 17 }, ["max", "ida"]]);
    const plain = placeSetup([{ bundle: "room-with-rules" }, { bundle: "payroll" }], { members: ["max"], packages: [] });
    expect([plain.till, plain.wages, plain.staff]).toEqual([undefined, undefined, []]);
    expect(placeSetup([{ bundle: "payroll" }], { packages: ["banking"] })).toMatchObject({ till: 500, wages: { sum: 60, hour: 18 } });
  });

  it("print money notes in the wake's New line, before the counts", () => {
    const news = { heard: 1, notices: 0, posts: [], messages: 0, notes: ["Brewed paid your wage of 30."] };
    expect(wakeParts({ time: "18:00", rules: "", people: [], things: [], holding: [], reach: [], news, spots: [], places: [] }).news)
      .toEqual(["Brewed paid your wage of 30.", "1 line heard. Use read."]);
  });

  it("let a phone transfer to a person", () => {
    const [app] = placeSetup([{ bundle: "phone-banking" }]).things;
    expect(app?.actions.find((action) => action.moves?.to === "person")?.name).toBe("transfer {amount} to {person}");
  });
});
