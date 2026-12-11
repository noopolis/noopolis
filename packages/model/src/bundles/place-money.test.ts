import { describe, expect, it } from "vitest";
import { emptySociety } from "../project/model.ts";
import type { Society, Team } from "../project/schema.ts";
import { teamSetup } from "./place-preview.ts";
import { placeMoney, setPayment, setPayroll } from "./place-money.ts";

const cafe = (): { s: Society; team: Team } => {
  const team: Team = { id: "cafe", name: "Cafe", parentId: null, color: "gold", description: "", mode: "swarm", leadId: null, dynamics: "", groupType: "Team" };
  const s: Society = { ...emptySociety("S"), teams: [team], people: [
    { id: "max", name: "Max", role: "", portrait: -1, traits: [], story: "", goal: "", instructions: "", tools: [], teamIds: ["cafe"] },
  ] };
  return { s, team };
};

describe("a place's money from its sidebar", () => {
  it("turns on a counter that takes cards and wages over the counter and payroll bundles, and reads them back", () => {
    const { s, team } = cafe();
    expect(placeMoney(s, team)).toEqual({ banking: false, staff: [] });
    setPayment(team, "card");
    expect(team.bundles?.map((entry) => entry.bundle)).toEqual(["room-with-rules", "counter-service"]);
    setPayroll(team, {});
    s.liveSession = { banking: { balance: 100, creditLimit: 200 } };
    expect(placeMoney(s, team)).toEqual({ banking: true, payment: "card", payroll: { till: 500, wage: 60, payday: 18 }, staff: ["max"] });
    setPayroll(team, { wage: 75, payday: 30 });
    expect(placeMoney(s, team).payroll).toEqual({ till: 500, wage: 75, payday: 23 });
    setPayroll(team, null);
    setPayment(team, null);
    expect(team.bundles?.map((entry) => entry.bundle)).toEqual(["room-with-rules"]);
    expect(placeMoney(s, team)).toEqual({ banking: true, staff: [] });
  });

  it("names how customers pay, and its counter offers only that way to pay", () => {
    const { s, team } = cafe();
    s.liveSession = { banking: { balance: 100, creditLimit: 200 } };
    const pays = (): string[] => teamSetup(s, team).things.flatMap((thing) => thing.actions.filter((action) => action.moves?.to === "place")
      .map((action) => thing.label + ": " + action.name)).filter((line) => line.includes("flat white"));
    setPayment(team, "card");
    expect(pays()).toEqual(["card reader: pay for flat white by debit card", "card reader: pay for flat white by credit card"]);
    setPayment(team, "cash");
    expect(placeMoney(s, team).payment).toBe("cash");
    expect(pays()).toEqual(["till: pay for flat white in cash"]);
    setPayment(team, "both");
    expect(pays()).toHaveLength(3);
    expect(team.bundles?.filter((entry) => entry.bundle === "counter-service")).toHaveLength(1);
  });
});
