import { describe, expect, it } from "vitest";
import { actionChoices, matchAction } from "./action-args.ts";

const actions = [{ name: "check balance" }, { name: "withdraw {amount}" }, { name: "transfer {amount} to {person}" }];

describe("action arguments", () => {
  it("matches plain names and fills in the amount and person the agent names", () => {
    expect(matchAction(actions, "Check  balance")).toEqual({ action: actions[0] });
    expect(matchAction(actions, "withdraw 20")).toEqual({ action: actions[1], amount: 20 });
    expect(matchAction(actions, "transfer 15 to @max")).toEqual({ action: actions[2], amount: 15, person: "@max" });
    expect(matchAction(actions, "withdraw lots")).toBeUndefined();
  });

  it("lists every way to say an action for a small model's grammar", () => {
    expect(actionChoices("withdraw {amount}", [])).toEqual(["withdraw 5", "withdraw 10", "withdraw 20", "withdraw 50"]);
    expect(actionChoices("transfer {amount} to {person}", ["@max"])).toContain("transfer 20 to @max");
    expect(actionChoices("check balance", ["@max"])).toEqual(["check balance"]);
  });
});
