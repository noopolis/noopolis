import { describe, expect, it } from "vitest";
import { placeSetup } from "./place-setup.ts";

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

  it("let a place take cards into its till, and a phone transfer to a person", () => {
    const [reader] = placeSetup([{ bundle: "card-payments" }]).things;
    expect(reader?.actions.map((action) => [action.name, action.moves?.from, action.moves?.to])).toEqual([
      ["pay {amount} by debit card", "debit", "place"], ["pay {amount} by credit card", "credit", "place"],
    ]);
    const [app] = placeSetup([{ bundle: "phone-banking" }]).things;
    expect(app?.actions.find((action) => action.moves?.to === "person")?.name).toBe("transfer {amount} to {person}");
  });
});
